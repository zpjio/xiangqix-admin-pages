import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  Coins,
  Copy,
  Edit3,
  Handshake,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  TicketPercent,
  X,
} from 'lucide-react';
import { formatDateShort, formatDateTime, truncateId } from '../lib/format';
import {
  createCommercializationApi,
  type AdminAffiliateCommissionDto,
  type AdminAffiliatePartnerDto,
  type AdminBillingCouponDto,
  type AdminMobilePointsConfigDto,
  type AdminMobilePointsConfigValues,
  type AdminPlanDto,
  type ExpiryReminderRunStats,
} from '../services/commercializationApi';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';

export interface CommercializationConfigPanelProps {
  apiBase?: string;
  token?: string | null;
  initialSubTab?: SubTab;
  onClearInitialSubTab?: () => void;
  onNotify?: (message: string, kind?: 'success' | 'error') => void;
}

type SubTab = 'plans' | 'points' | 'coupons' | 'affiliates' | 'reminders';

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
    case 'reversed':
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
  initialSubTab,
  onClearInitialSubTab,
  onNotify,
}) => {
  const api = useMemo(() => createCommercializationApi({ apiBase, token }), [apiBase, token]);
  const [tab, setTab] = useState<SubTab>(initialSubTab || 'plans');

  useEffect(() => {
    if (initialSubTab) {
      setTab(initialSubTab);
      onClearInitialSubTab?.();
    }
  }, [initialSubTab, onClearInitialSubTab]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<Omit<ConfirmDialogProps, 'onCancel'> | null>(
    null,
  );
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Plans state
  const [plans, setPlans] = useState<AdminPlanDto[]>([]);
  const [editingPlan, setEditingPlan] = useState<AdminPlanDto | null>(null);

  // Mobile points config state
  const [pointsConfig, setPointsConfig] = useState<AdminMobilePointsConfigDto | null>(null);
  const [pointsDefaults, setPointsDefaults] = useState<AdminMobilePointsConfigValues | null>(null);
  const [pointsDraft, setPointsDraft] = useState<AdminMobilePointsConfigValues | null>(null);

  // Coupons state (use Yuan for fixed amount & min threshold to avoid 100x ops mistakes)
  const [coupons, setCoupons] = useState<AdminBillingCouponDto[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponDesc, setCouponDesc] = useState('');
  const [couponType, setCouponType] = useState<'fixed_cents' | 'percent_off'>('fixed_cents');
  const [couponAmountInput, setCouponAmountInput] = useState('5');
  const [couponMinYuanInput, setCouponMinYuanInput] = useState('0');
  const [couponMaxUses, setCouponMaxUses] = useState('');
  const [couponPerUser, setCouponPerUser] = useState(1);
  const [couponEndsDate, setCouponEndsDate] = useState('');
  const [couponTag, setCouponTag] = useState('');
  const [togglingCouponId, setTogglingCouponId] = useState<string | null>(null);

  // Affiliates state
  const [affiliates, setAffiliates] = useState<AdminAffiliatePartnerDto[]>([]);
  const [commissions, setCommissions] = useState<AdminAffiliateCommissionDto[]>([]);
  const [commissionPartnerFilter, setCommissionPartnerFilter] = useState<string>('');
  const [editingAffCode, setEditingAffCode] = useState<string | null>(null);
  const [affCode, setAffCode] = useState('');
  const [affName, setAffName] = useState('');
  const [affChannel, setAffChannel] = useState('');
  const [affCoupon, setAffCoupon] = useState('');
  const [affBps, setAffBps] = useState(2000);
  const [affEnabled, setAffEnabled] = useState(true);
  const [affNotes, setAffNotes] = useState('');
  const [updatingCommissionId, setUpdatingCommissionId] = useState<string | null>(null);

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

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(text);
      setTimeout(() => setCopiedKey((prev) => (prev === text ? null : prev)), 1500);
    } catch {
      notify('剪贴板写入失败，请手动复制', 'error');
    }
  };

  const loadCurrentTab = async (target: SubTab = tab, partnerFilter = commissionPartnerFilter) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (target === 'plans') {
        const list = await api.listPlans();
        setPlans(list);
      } else if (target === 'points') {
        const res = await api.getMobilePointsConfig();
        setPointsConfig(res.config);
        setPointsDefaults(res.defaults);
        setPointsDraft({
          welcomeBonus: res.config.welcomeBonus,
          checkinCycleRewards: [...res.config.checkinCycleRewards],
          dailyFreeQuotas: { ...res.config.dailyFreeQuotas },
          featureCosts: { ...res.config.featureCosts },
          dailyTaskRewards: { ...res.config.dailyTaskRewards },
        });
      } else if (target === 'coupons') {
        setCoupons(await api.listCoupons());
      } else if (target === 'affiliates') {
        const [a, c] = await Promise.all([
          api.listAffiliates(),
          api.listAffiliateCommissions(partnerFilter || undefined),
        ]);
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

  const handleCommissionFilterChange = async (partnerCode: string) => {
    setCommissionPartnerFilter(partnerCode);
    setLoading(true);
    try {
      setCommissions(await api.listAffiliateCommissions(partnerCode || undefined));
    } catch (err) {
      notify(err instanceof Error ? err.message : '筛选佣金明细失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    const planSnapshot = editingPlan;
    setConfirmState({
      open: true,
      title: `确认保存档位「${planSnapshot.code}」配额`,
      description: '保存后将实时同步至桌面端与移动端权益目录，影响该档位用户的配额上限。',
      impacts: [
        `云棋谱上限：${planSnapshot.features.maxSyncedGames} 局 · 设备数：${planSnapshot.features.maxDevices} 台`,
        `AI 识谱 ${planSnapshot.features.visionDaily}/日 · AI 教练 ${planSnapshot.features.aiCoachDaily}/日`,
      ],
      confirmLabel: '确认保存并生效',
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          await api.updatePlan(planSnapshot.code, {
            name: planSnapshot.name,
            active: planSnapshot.code === 'free' ? true : planSnapshot.active,
            features: planSnapshot.features,
          });
          setConfirmState(null);
          setEditingPlan(null);
          await loadCurrentTab('plans');
          notify(`档位 ${planSnapshot.code} 已更新`);
        } catch (err) {
          notify(err instanceof Error ? err.message : '保存失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawVal = Number(couponAmountInput);
    const rawMin = Number(couponMinYuanInput || '0');
    if (!Number.isFinite(rawVal) || rawVal <= 0) {
      notify('请输入有效的优惠数值', 'error');
      return;
    }
    const discountValue =
      couponType === 'fixed_cents' ? Math.round(rawVal * 100) : Math.round(rawVal);
    if (couponType === 'percent_off' && (discountValue < 1 || discountValue > 99)) {
      notify('折扣百分比需在 1 ~ 99 之间', 'error');
      return;
    }
    if (!Number.isFinite(rawMin) || rawMin < 0) {
      notify('使用门槛金额无效', 'error');
      return;
    }
    const minAmountCents = Math.round(rawMin * 100);
    const endsAtMs = couponEndsDate
      ? new Date(`${couponEndsDate}T23:59:59+08:00`).getTime()
      : null;

    setLoading(true);
    try {
      await api.createCoupon({
        code: couponCode.trim().toUpperCase(),
        description: couponDesc.trim(),
        discountType: couponType,
        discountValue,
        minAmountCents,
        skuCodes: [],
        maxUses: couponMaxUses.trim() ? Number(couponMaxUses) : null,
        perUserLimit: Number(couponPerUser),
        endsAtMs: endsAtMs && Number.isFinite(endsAtMs) ? endsAtMs : null,
        campaignTag: couponTag.trim(),
      });
      setCouponCode('');
      setCouponDesc('');
      setCouponTag('');
      setCouponEndsDate('');
      await loadCurrentTab('coupons');
      notify('优惠码创建成功');
    } catch (err) {
      notify(err instanceof Error ? err.message : '创建优惠码失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleCoupon = async (c: AdminBillingCouponDto) => {
    setTogglingCouponId(c.id);
    try {
      const updated = await api.patchCoupon(c.id, !c.active);
      setCoupons((prev) => prev.map((item) => (item.id === c.id ? updated : item)));
      notify(`优惠码 ${c.code} 已${updated.active ? '启用' : '停用'}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '切换优惠码状态失败', 'error');
    } finally {
      setTogglingCouponId(null);
    }
  };

  const resetAffiliateForm = () => {
    setEditingAffCode(null);
    setAffCode('');
    setAffName('');
    setAffChannel('');
    setAffCoupon('');
    setAffBps(2000);
    setAffEnabled(true);
    setAffNotes('');
  };

  const startEditAffiliate = (a: AdminAffiliatePartnerDto) => {
    setEditingAffCode(a.code);
    setAffCode(a.code);
    setAffName(a.partnerName);
    setAffChannel(a.downloadChannelCode || '');
    setAffCoupon(a.couponCode || '');
    setAffBps(a.commissionBps);
    setAffEnabled(a.enabled);
    setAffNotes(a.notes || '');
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
        enabled: affEnabled,
        notes: affNotes.trim() || null,
      });
      const wasEdit = Boolean(editingAffCode);
      resetAffiliateForm();
      await loadCurrentTab('affiliates');
      notify(wasEdit ? '分销合作方已更新' : '分销合作方已保存');
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存合作方失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAffiliateEnabled = async (a: AdminAffiliatePartnerDto) => {
    setLoading(true);
    try {
      await api.upsertAffiliate({
        code: a.code,
        partnerName: a.partnerName,
        downloadChannelCode: a.downloadChannelCode,
        couponCode: a.couponCode,
        commissionBps: a.commissionBps,
        enabled: !a.enabled,
        notes: a.notes,
      });
      await loadCurrentTab('affiliates');
      notify(`合作方「${a.partnerName}」已${a.enabled ? '停用' : '启用'}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '更新合作方状态失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const requestCommissionStatusUpdate = (
    cm: AdminAffiliateCommissionDto,
    nextStatus: 'settled' | 'reversed',
  ) => {
    const isSettle = nextStatus === 'settled';
    setConfirmState({
      open: true,
      title: isSettle ? '确认标记该笔佣金为「已结算」' : '确认作废该笔分销佣金',
      description: isSettle
        ? '标记后将计入该合作方的「累计已结算佣金」，并写入审计日志。'
        : '作废后该笔订单不再计入有效分销单数与待结算佣金（适用于退款订单）。',
      impacts: [
        `合作方：${cm.partnerCode}`,
        `归因佣金：${centsToYuan(cm.commissionCents)}（订单实付 ${centsToYuan(cm.orderAmountCents)}）`,
      ],
      danger: !isSettle,
      confirmLabel: isSettle ? '确认已结算' : '确认作废',
      onConfirm: async () => {
        setConfirmLoading(true);
        setUpdatingCommissionId(cm.id);
        try {
          await api.updateAffiliateCommissionStatus(cm.id, nextStatus);
          setConfirmState(null);
          await loadCurrentTab('affiliates');
          notify(isSettle ? '佣金已标记结算' : '佣金已作废');
        } catch (err) {
          notify(err instanceof Error ? err.message : '更新佣金状态失败', 'error');
        } finally {
          setConfirmLoading(false);
          setUpdatingCommissionId(null);
        }
      },
    });
  };

  const requestRunReminders = () => {
    setConfirmState({
      open: true,
      title: '确认立即执行会员到期站内信扫描',
      description: '将扫描 7 天内即将到期的试用与付费会员（跳过永久版），同一提醒周期内置幂等去重，不会重复打扰。',
      confirmLabel: '立即扫描并发送',
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          const stats = await api.runExpiryReminders();
          setReminderStats(stats);
          setConfirmState(null);
          notify(
            `扫描完成：检查 ${stats.scannedUsers} 位临期用户，新发送 ${stats.sentMessages} 条站内信${
              typeof stats.weappSent === 'number' ? `、${stats.weappSent} 条微信订阅通知` : ''
            }`,
          );
        } catch (err) {
          notify(err instanceof Error ? err.message : '执行失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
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

  const handleResetPointsDefaults = () => {
    if (!pointsDefaults) return;
    setPointsDraft({
      welcomeBonus: pointsDefaults.welcomeBonus,
      checkinCycleRewards: [...pointsDefaults.checkinCycleRewards],
      dailyFreeQuotas: { ...pointsDefaults.dailyFreeQuotas },
      featureCosts: { ...pointsDefaults.featureCosts },
      dailyTaskRewards: { ...pointsDefaults.dailyTaskRewards },
    });
    notify('已填充推荐默认值，点击「保存积分配置」后生效');
  };

  const handleSavePointsConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pointsDraft) return;
    const snap = structuredClone(pointsDraft);
    const taskSum =
      snap.dailyTaskRewards.dailyPlay +
      snap.dailyTaskRewards.dailyPuzzle +
      snap.dailyTaskRewards.dailyMistake;
    setConfirmState({
      open: true,
      title: '确认保存移动端积分与配额配置',
      description: '保存后将通过 /v1/meta 实时下发至移动端，无需发版（迎新礼包仅对后续新用户生效）。',
      impacts: [
        `每日免费：支招 ${snap.dailyFreeQuotas.aiHint} · 复盘 ${snap.dailyFreeQuotas.gameReview} · 残局提示 ${snap.dailyFreeQuotas.puzzleHint}`,
        `超额扣分：支招 ${snap.featureCosts.aiHint} · 复盘 ${snap.featureCosts.gameReview} · 残局提示 ${snap.featureCosts.puzzleHint}`,
        `迎新礼包 ${snap.welcomeBonus} 分 · 每日任务合计 ${taskSum} 分`,
      ],
      confirmLabel: '确认保存并生效',
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          const res = await api.updateMobilePointsConfig(snap);
          setPointsConfig(res.config);
          setPointsDefaults(res.defaults);
          setPointsDraft({
            welcomeBonus: res.config.welcomeBonus,
            checkinCycleRewards: [...res.config.checkinCycleRewards],
            dailyFreeQuotas: { ...res.config.dailyFreeQuotas },
            featureCosts: { ...res.config.featureCosts },
            dailyTaskRewards: { ...res.config.dailyTaskRewards },
          });
          setConfirmState(null);
          notify(`积分与配额配置已更新至 v${res.config.version}`);
        } catch (err) {
          notify(err instanceof Error ? err.message : '保存积分配置失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const subTabs: { key: SubTab; label: string; icon: typeof Layers }[] = [
    { key: 'plans', label: '套餐档位配额', icon: Layers },
    { key: 'points', label: '积分与配额', icon: Coins },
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
                  <th className="px-4 py-3 font-medium">云棋谱 / 设备</th>
                  <th className="px-4 py-3 font-medium">快照保留</th>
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
                        {p.features.maxSyncedGames.toLocaleString()} 局 · {p.features.maxDevices} 台
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[var(--xq-text-secondary)]">
                        {p.features.snapshotDays} 天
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

      {/* 1.5 移动端积分与配额 */}
      {tab === 'points' && (
        <div className="space-y-4 text-xs">
          {!pointsDraft ? (
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-[var(--xq-text-muted)]">
              {loading ? '正在加载积分与配额配置…' : '暂无配置数据，请点击刷新重试'}
            </div>
          ) : (() => {
            const cycleTotal = pointsDraft.checkinCycleRewards.reduce(
              (acc, v) => acc + (Number.isFinite(v) ? v : 0),
              0,
            );
            const cycleAvg = Math.round(cycleTotal / 7);
            const dailyTaskSum =
              pointsDraft.dailyTaskRewards.dailyPlay +
              pointsDraft.dailyTaskRewards.dailyPuzzle +
              pointsDraft.dailyTaskRewards.dailyMistake;
            const dailyFullOutput = cycleAvg + dailyTaskSum;
            const extraReviews =
              pointsDraft.featureCosts.gameReview > 0
                ? Math.floor(dailyFullOutput / pointsDraft.featureCosts.gameReview)
                : null;
            const extraHints =
              pointsDraft.featureCosts.aiHint > 0
                ? Math.floor(dailyFullOutput / pointsDraft.featureCosts.aiHint)
                : null;

            return (
              <form onSubmit={handleSavePointsConfig} className="space-y-4">
                {/* 经济模型速算条 */}
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 lg:grid-cols-4">
                  <div>
                    <div className="text-[11px] text-[var(--xq-text-muted)]">7 日连签总计</div>
                    <div className="mt-1 font-mono-num text-base font-semibold text-[var(--xq-accent)]">
                      {cycleTotal} 分
                      <span className="ml-1.5 text-[11px] font-normal text-[var(--xq-text-muted)]">
                        日均 {cycleAvg}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--xq-text-muted)]">每日全勤产出</div>
                    <div className="mt-1 font-mono-num text-base font-semibold text-[var(--xq-jade)]">
                      {dailyFullOutput} 分
                      <span className="ml-1.5 text-[11px] font-normal text-[var(--xq-text-muted)]">
                        任务 {dailyTaskSum}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--xq-text-muted)]">等效超额能力</div>
                    <div className="mt-1 font-mono-num text-[13px] font-medium text-[var(--xq-text-primary)]">
                      {extraReviews === null ? '复盘免费' : `≈ ${extraReviews} 次复盘`}
                      <span className="mx-1 text-[var(--xq-text-muted)]">/</span>
                      {extraHints === null ? '支招免费' : `${extraHints} 次支招`}
                    </div>
                  </div>
                  <div className="flex flex-col justify-center lg:items-end">
                    <div className="font-mono-num text-[12px] font-medium text-[var(--xq-text-secondary)]">
                      当前版本 v{pointsConfig?.version ?? 1}
                    </div>
                    <div className="mt-0.5 font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                      {pointsConfig?.updatedAt
                        ? `更新于 ${formatDateTime(pointsConfig.updatedAt)}`
                        : '使用推荐默认值'}
                    </div>
                  </div>
                </div>

                {/* 4 分组紧凑表单 */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* 每日免费额度 */}
                  <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
                    <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-2">
                      <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                        每日免费额度
                      </span>
                      <span className="text-[11px] text-[var(--xq-text-muted)]">范围 0 ~ 100 次/日</span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-[var(--xq-text-secondary)]">引擎支招</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          required
                          className={`${INPUT_CLS} font-mono-num`}
                          value={pointsDraft.dailyFreeQuotas.aiHint}
                          onChange={(e) =>
                            setPointsDraft({
                              ...pointsDraft,
                              dailyFreeQuotas: {
                                ...pointsDraft.dailyFreeQuotas,
                                aiHint: Math.trunc(Number(e.target.value) || 0),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--xq-text-secondary)]">全盘复盘</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          required
                          className={`${INPUT_CLS} font-mono-num`}
                          value={pointsDraft.dailyFreeQuotas.gameReview}
                          onChange={(e) =>
                            setPointsDraft({
                              ...pointsDraft,
                              dailyFreeQuotas: {
                                ...pointsDraft.dailyFreeQuotas,
                                gameReview: Math.trunc(Number(e.target.value) || 0),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--xq-text-secondary)]">残局提示</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          required
                          className={`${INPUT_CLS} font-mono-num`}
                          value={pointsDraft.dailyFreeQuotas.puzzleHint}
                          onChange={(e) =>
                            setPointsDraft({
                              ...pointsDraft,
                              dailyFreeQuotas: {
                                ...pointsDraft.dailyFreeQuotas,
                                puzzleHint: Math.trunc(Number(e.target.value) || 0),
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                  </div>

                  {/* 超额单次消耗 */}
                  <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
                    <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-2">
                      <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                        超额单次扣分
                      </span>
                      <span className="text-[11px] text-[var(--xq-text-muted)]">范围 0 ~ 500 分/次</span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-[var(--xq-text-secondary)]">引擎支招</span>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          required
                          className={`${INPUT_CLS} font-mono-num`}
                          value={pointsDraft.featureCosts.aiHint}
                          onChange={(e) =>
                            setPointsDraft({
                              ...pointsDraft,
                              featureCosts: {
                                ...pointsDraft.featureCosts,
                                aiHint: Math.trunc(Number(e.target.value) || 0),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--xq-text-secondary)]">全盘复盘</span>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          required
                          className={`${INPUT_CLS} font-mono-num`}
                          value={pointsDraft.featureCosts.gameReview}
                          onChange={(e) =>
                            setPointsDraft({
                              ...pointsDraft,
                              featureCosts: {
                                ...pointsDraft.featureCosts,
                                gameReview: Math.trunc(Number(e.target.value) || 0),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--xq-text-secondary)]">残局提示</span>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          required
                          className={`${INPUT_CLS} font-mono-num`}
                          value={pointsDraft.featureCosts.puzzleHint}
                          onChange={(e) =>
                            setPointsDraft({
                              ...pointsDraft,
                              featureCosts: {
                                ...pointsDraft.featureCosts,
                                puzzleHint: Math.trunc(Number(e.target.value) || 0),
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* 迎新与 7 日连签 */}
                <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--xq-border)] pb-2">
                    <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                      迎新礼包与 7 日连签奖励
                    </span>
                    <span className="text-[11px] text-[var(--xq-text-muted)]">
                      迎新礼仅对后续新用户生效；签到周期固定 7 天
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-8">
                    <label className="space-y-1 md:col-span-1">
                      <span className="text-[var(--xq-accent)] font-medium">迎新礼包</span>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        required
                        className={`${INPUT_CLS} font-mono-num`}
                        value={pointsDraft.welcomeBonus}
                        onChange={(e) =>
                          setPointsDraft({
                            ...pointsDraft,
                            welcomeBonus: Math.trunc(Number(e.target.value) || 0),
                          })
                        }
                      />
                    </label>
                    {pointsDraft.checkinCycleRewards.map((val, idx) => (
                      <label key={idx} className="space-y-1">
                        <span className="text-[var(--xq-text-secondary)]">第 {idx + 1} 天</span>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          required
                          className={`${INPUT_CLS} font-mono-num`}
                          value={val}
                          onChange={(e) => {
                            const nextCycle = [...pointsDraft.checkinCycleRewards];
                            nextCycle[idx] = Math.trunc(Number(e.target.value) || 0);
                            setPointsDraft({
                              ...pointsDraft,
                              checkinCycleRewards: nextCycle,
                            });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* 每日活跃任务奖励 */}
                <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
                  <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-2">
                    <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                      每日活跃任务奖励
                    </span>
                    <span className="text-[11px] text-[var(--xq-text-muted)]">范围 0 ~ 500 分/项</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="space-y-1">
                      <span className="text-[var(--xq-text-secondary)]">每日对弈（≥10回合）</span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        required
                        className={`${INPUT_CLS} font-mono-num`}
                        value={pointsDraft.dailyTaskRewards.dailyPlay}
                        onChange={(e) =>
                          setPointsDraft({
                            ...pointsDraft,
                            dailyTaskRewards: {
                              ...pointsDraft.dailyTaskRewards,
                              dailyPlay: Math.trunc(Number(e.target.value) || 0),
                            },
                          })
                        }
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[var(--xq-text-secondary)]">每日残局</span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        required
                        className={`${INPUT_CLS} font-mono-num`}
                        value={pointsDraft.dailyTaskRewards.dailyPuzzle}
                        onChange={(e) =>
                          setPointsDraft({
                            ...pointsDraft,
                            dailyTaskRewards: {
                              ...pointsDraft.dailyTaskRewards,
                              dailyPuzzle: Math.trunc(Number(e.target.value) || 0),
                            },
                          })
                        }
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[var(--xq-text-secondary)]">每日错题重练</span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        required
                        className={`${INPUT_CLS} font-mono-num`}
                        value={pointsDraft.dailyTaskRewards.dailyMistake}
                        onChange={(e) =>
                          setPointsDraft({
                            ...pointsDraft,
                            dailyTaskRewards: {
                              ...pointsDraft.dailyTaskRewards,
                              dailyMistake: Math.trunc(Number(e.target.value) || 0),
                            },
                          })
                        }
                      />
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={loading || !pointsDefaults}
                    onClick={handleResetPointsDefaults}
                    className={SECONDARY_BTN_CLS}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>恢复推荐默认</span>
                  </button>
                  <button type="submit" disabled={loading} className={PRIMARY_BTN_CLS}>
                    {loading ? '保存中…' : '保存积分配置'}
                  </button>
                </div>
              </form>
            );
          })()}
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
                金额均以「元」输入，提交时自动换算为分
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
                  onChange={(e) => {
                    const next = e.target.value as 'fixed_cents' | 'percent_off';
                    setCouponType(next);
                    setCouponAmountInput(next === 'fixed_cents' ? '5' : '15');
                  }}
                >
                  <option value="fixed_cents">直减金额（元）</option>
                  <option value="percent_off">折扣立减百分比（1-99%）</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">
                  {couponType === 'fixed_cents' ? '立减金额（元）*' : '立减比例（1-99%）*'}
                </span>
                <input
                  type="number"
                  step={couponType === 'fixed_cents' ? '0.01' : '1'}
                  min={couponType === 'fixed_cents' ? '0.01' : '1'}
                  max={couponType === 'percent_off' ? '99' : undefined}
                  required
                  className={`${INPUT_CLS} font-mono-num`}
                  value={couponAmountInput}
                  onChange={(e) => setCouponAmountInput(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">使用门槛（元，0 不限）</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className={`${INPUT_CLS} font-mono-num`}
                  value={couponMinYuanInput}
                  onChange={(e) => setCouponMinYuanInput(e.target.value)}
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
                <span className="text-[var(--xq-text-secondary)]">截止日期（可选）</span>
                <input
                  type="date"
                  className={`${INPUT_CLS} font-mono-num`}
                  value={couponEndsDate}
                  onChange={(e) => setCouponEndsDate(e.target.value)}
                />
              </label>
              <label className="space-y-1 sm:col-span-2 md:col-span-4">
                <span className="text-[var(--xq-text-secondary)]">活动标签（可选）</span>
                <input
                  placeholder="如 2026_spring"
                  className={INPUT_CLS}
                  value={couponTag}
                  onChange={(e) => setCouponTag(e.target.value)}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--xq-text-muted)]">
                预览规则：
                <strong className="text-[var(--xq-accent)] ml-1">
                  {couponType === 'fixed_cents'
                    ? `立减 ¥${Number(couponAmountInput || 0).toFixed(2)}`
                    : `立减 ${Number(couponAmountInput || 0)}%（实付 ${(100 - Number(couponAmountInput || 0)).toFixed(0)}%）`}
                </strong>
                {Number(couponMinYuanInput || 0) > 0
                  ? ` · 满 ¥${Number(couponMinYuanInput).toFixed(2)} 可用`
                  : ' · 无门槛'}
              </span>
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
                  <th className="px-4 py-3 font-medium">有效期 / 标签</th>
                  <th className="px-4 py-3 font-medium">状态</th>
                  <th className="px-4 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {coupons.map((c) => (
                  <tr
                    key={c.id}
                    className={`hover:bg-[var(--xq-bg-elevated)]/50 transition-colors ${
                      c.active ? '' : 'opacity-65'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num rounded bg-[var(--xq-bg-elevated)] px-2 py-0.5 font-semibold text-[var(--xq-text-primary)]">
                          {c.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(c.code)}
                          aria-label={`复制优惠码 ${c.code}`}
                          className="rounded p-0.5 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                        >
                          {copiedKey === c.code ? (
                            <Check className="h-3 w-3 text-[var(--xq-jade)]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      {c.description && (
                        <div className="mt-0.5 text-[11px] text-[var(--xq-text-muted)] truncate max-w-[200px]">
                          {c.description}
                        </div>
                      )}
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
                    <td className="px-4 py-3 text-[11px] text-[var(--xq-text-secondary)]">
                      <div className="font-mono-num">
                        {c.endsAt ? `至 ${formatDateShort(c.endsAt)}` : '长期有效'}
                      </div>
                      {c.campaignTag && (
                        <div className="text-[var(--xq-text-muted)]">{c.campaignTag}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          c.active
                            ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                            : 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]'
                        }`}
                      >
                        {c.active ? '启用' : '已停用'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={togglingCouponId === c.id}
                        onClick={() => void handleToggleCoupon(c)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          c.active
                            ? 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)] hover:brightness-110'
                            : 'border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)] hover:brightness-110'
                        }`}
                      >
                        {c.active ? '停用' : '重新启用'}
                      </button>
                    </td>
                  </tr>
                ))}
                {coupons.length === 0 && !loading && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[var(--xq-text-muted)]">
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
            className={`space-y-4 rounded-xl border bg-[var(--xq-bg-surface)] p-4 sm:p-5 text-xs ${
              editingAffCode ? 'border-[var(--xq-accent)]/60' : 'border-[var(--xq-border)]'
            }`}
          >
            <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-2.5">
              <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                {editingAffCode ? `编辑分销合作方 · ${editingAffCode}` : '新增 / 更新分销合作方'}
              </span>
              {editingAffCode ? (
                <button
                  type="button"
                  onClick={resetAffiliateForm}
                  className="text-xs text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                >
                  取消编辑
                </button>
              ) : (
                <span className="text-[11px] text-[var(--xq-text-muted)]">
                  支持绑定下载渠道码或专属优惠码自动归因
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">合作方编码 *</span>
                <input
                  required
                  disabled={Boolean(editingAffCode)}
                  placeholder="如 KOL_WANG"
                  className={`${INPUT_CLS} font-mono-num uppercase disabled:opacity-60`}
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

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--xq-text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={affEnabled}
                  onChange={(e) => setAffEnabled(e.target.checked)}
                  className="accent-[var(--xq-accent-bg)]"
                />
                <span>启用该合作方归因</span>
              </label>
              <div className="flex items-center gap-2">
                {editingAffCode && (
                  <button type="button" onClick={resetAffiliateForm} className={SECONDARY_BTN_CLS}>
                    取消
                  </button>
                )}
                <button type="submit" disabled={loading} className={PRIMARY_BTN_CLS}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>{editingAffCode ? '保存修改' : '保存分销合作方'}</span>
                </button>
              </div>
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
                  <th className="px-4 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {affiliates.map((a) => (
                  <tr
                    key={a.code}
                    className={`hover:bg-[var(--xq-bg-elevated)]/50 transition-colors ${
                      a.enabled ? '' : 'opacity-60'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <span className="font-mono-num rounded bg-[var(--xq-bg-elevated)] px-2 py-0.5 font-semibold text-[var(--xq-text-primary)]">
                        {a.code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--xq-text-primary)]">{a.partnerName}</div>
                      {a.notes && (
                        <div className="text-[11px] text-[var(--xq-text-muted)] truncate max-w-[180px]">
                          {a.notes}
                        </div>
                      )}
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
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditAffiliate(a)}
                          className="rounded-md border border-[var(--xq-border)] px-2 py-1 text-[11px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-accent)] cursor-pointer"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void handleToggleAffiliateEnabled(a)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                            a.enabled
                              ? 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                              : 'border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                          }`}
                        >
                          {a.enabled ? '停用' : '启用'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {affiliates.length === 0 && !loading && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[var(--xq-text-muted)]">
                      暂无分销合作方，可在上方表单添加首位推广主播
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--xq-border)] px-4 py-3 text-xs">
              <span className="font-semibold text-[var(--xq-text-primary)]">
                分销佣金明细（共 {commissions.length} 条）
              </span>
              <select
                aria-label="按合作方筛选佣金"
                value={commissionPartnerFilter}
                onChange={(e) => void handleCommissionFilterChange(e.target.value)}
                className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1 text-xs text-[var(--xq-text-primary)]"
              >
                <option value="">全部合作方</option>
                {affiliates.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.partnerName} ({a.code})
                  </option>
                ))}
              </select>
            </div>
            {commissions.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--xq-text-muted)]">
                暂无分销佣金明细
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                    <th className="px-4 py-2.5 font-medium">合作方 / 订单</th>
                    <th className="px-4 py-2.5 font-medium">订单实付</th>
                    <th className="px-4 py-2.5 font-medium">归因佣金</th>
                    <th className="px-4 py-2.5 font-medium">时间</th>
                    <th className="px-4 py-2.5 font-medium">状态</th>
                    <th className="px-4 py-2.5 font-medium text-right">结算操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {commissions.map((cm) => {
                    const badge = commissionStatusBadge(cm.status);
                    return (
                      <tr
                        key={cm.id}
                        className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-mono-num font-medium text-[var(--xq-text-primary)]">
                            {cm.partnerCode}
                          </div>
                          <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                            订单 {truncateId(cm.orderId, 8, 4)}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-[var(--xq-text-secondary)]">
                          {centsToYuan(cm.orderAmountCents)}
                        </td>
                        <td className="px-4 py-2.5 font-mono-num">
                          <span className="font-semibold text-[var(--xq-accent)]">
                            {centsToYuan(cm.commissionCents)}
                          </span>
                          <span className="ml-1 text-[11px] text-[var(--xq-text-muted)]">
                            ({(cm.commissionBps / 100).toFixed(1)}%)
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                          <div>产：{formatDateTime(cm.createdAt)}</div>
                          {cm.settledAt && <div>结：{formatDateTime(cm.settledAt)}</div>}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {cm.status === 'pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={updatingCommissionId === cm.id}
                                onClick={() => requestCommissionStatusUpdate(cm, 'settled')}
                                className="rounded-md border border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] px-2 py-1 text-[11px] font-medium text-[var(--xq-jade)] hover:brightness-110 cursor-pointer disabled:opacity-50"
                              >
                                标记已结算
                              </button>
                              <button
                                type="button"
                                disabled={updatingCommissionId === cm.id}
                                onClick={() => requestCommissionStatusUpdate(cm, 'reversed')}
                                className="rounded-md border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-2 py-1 text-[11px] font-medium text-[var(--xq-crimson)] hover:brightness-110 cursor-pointer disabled:opacity-50"
                              >
                                作废
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[var(--xq-text-muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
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
                扫描 7 天内即将到期的试用与付费会员（自动跳过终身版），按「试用剩 2 天 / 会员剩 7、3、1 天」发送无弹窗温和站内信与微信订阅消息，内置幂等去重，可随时手动触发或接入每日 Cron。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={requestRunReminders}
              className={PRIMARY_BTN_CLS}
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>{loading ? '扫描中…' : '立即扫描并发送到期提醒'}</span>
            </button>

            {reminderStats && (
              <div className="rounded-lg border border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] px-3 py-1.5 text-xs font-medium text-[var(--xq-jade)]">
                最近执行：扫描 {reminderStats.scannedUsers} 人，站内信 {reminderStats.sentMessages} 条
                {typeof reminderStats.weappSent === 'number'
                  ? `，微信订阅消息 ${reminderStats.weappSent} 条`
                  : ''}
              </div>
            )}
          </div>
        </div>
      )}

      {confirmState && (
        <ConfirmDialog
          {...confirmState}
          loading={confirmLoading}
          onCancel={() => !confirmLoading && setConfirmState(null)}
        />
      )}
    </div>
  );
};
