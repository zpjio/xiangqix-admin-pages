import React, { useEffect, useMemo, useState } from 'react';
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

function centsToYuan(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-700">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['plans', '套餐档位配额'],
              ['coupons', '优惠码管理'],
              ['affiliates', '主播 CPS 分销'],
              ['reminders', '温和到期提醒'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                tab === key
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadCurrentTab(tab)}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600"
        >
          {loading ? '同步中…' : '刷新'}
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">Code (只读)</th>
                  <th className="px-3 py-2">名称</th>
                  <th className="px-3 py-2">云棋谱</th>
                  <th className="px-3 py-2">设备数</th>
                  <th className="px-3 py-2">AI 识谱/日</th>
                  <th className="px-3 py-2">AI 教练/日</th>
                  <th className="px-3 py-2">自动下棋 / 直播</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {plans.map((p) => (
                  <tr key={p.code}>
                    <td className="px-3 py-2 font-mono font-semibold">{p.code}</td>
                    <td className="px-3 py-2">{p.name}</td>
                    <td className="px-3 py-2">{p.features.maxSyncedGames}</td>
                    <td className="px-3 py-2">{p.features.maxDevices}</td>
                    <td className="px-3 py-2">{p.features.visionDaily}</td>
                    <td className="px-3 py-2">{p.features.aiCoachDaily}</td>
                    <td className="px-3 py-2">
                      {p.features.linkAutoPlay ? '自动下棋' : '—'} /{' '}
                      {p.features.liveBroadcast ? '直播' : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => setEditingPlan(structuredClone(p))}
                        className="text-emerald-600 hover:underline"
                      >
                        编辑配额
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editingPlan && (
            <form
              onSubmit={handleSavePlan}
              className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 text-xs dark:border-emerald-800 dark:bg-slate-800/60"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  编辑档位：<code className="font-mono">{editingPlan.code}</code>
                </span>
                <button
                  type="button"
                  onClick={() => setEditingPlan(null)}
                  className="text-slate-500 hover:text-slate-800"
                >
                  取消
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <label className="space-y-1">
                  <span>显示名称</span>
                  <input
                    className="w-full rounded border px-2 py-1"
                    value={editingPlan.name}
                    onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                  />
                </label>
                <label className="space-y-1">
                  <span>云棋谱上限</span>
                  <input
                    type="number"
                    min={1}
                    className="w-full rounded border px-2 py-1"
                    value={editingPlan.features.maxSyncedGames}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, maxSyncedGames: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span>最大设备数</span>
                  <input
                    type="number"
                    min={1}
                    className="w-full rounded border px-2 py-1"
                    value={editingPlan.features.maxDevices}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, maxDevices: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span>快照保留天数</span>
                  <input
                    type="number"
                    min={1}
                    className="w-full rounded border px-2 py-1"
                    value={editingPlan.features.snapshotDays}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, snapshotDays: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span>AI 识谱 / 日</span>
                  <input
                    type="number"
                    min={0}
                    className="w-full rounded border px-2 py-1"
                    value={editingPlan.features.visionDaily}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, visionDaily: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1">
                  <span>AI 教练 / 日</span>
                  <input
                    type="number"
                    min={0}
                    className="w-full rounded border px-2 py-1"
                    value={editingPlan.features.aiCoachDaily}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, aiCoachDaily: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="flex items-center gap-2 pt-4">
                  <input
                    type="checkbox"
                    checked={editingPlan.features.linkAutoPlay}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, linkAutoPlay: e.target.checked },
                      })
                    }
                  />
                  <span>允许连线自动下棋</span>
                </label>
                <label className="flex items-center gap-2 pt-4">
                  <input
                    type="checkbox"
                    checked={editingPlan.features.liveBroadcast}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, liveBroadcast: e.target.checked },
                      })
                    }
                  />
                  <span>允许数字人直播</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="rounded-md bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                保存档位配置
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'coupons' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateCoupon}
            className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-4 text-xs md:grid-cols-4 dark:border-slate-700"
          >
            <input
              required
              placeholder="优惠码 (如 QIPU2026)"
              className="rounded border px-2 py-1.5 font-mono uppercase"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
            />
            <input
              placeholder="说明 (如 棋友专享立减 ¥5)"
              className="rounded border px-2 py-1.5"
              value={couponDesc}
              onChange={(e) => setCouponDesc(e.target.value)}
            />
            <select
              className="rounded border px-2 py-1.5"
              value={couponType}
              onChange={(e) => setCouponType(e.target.value as 'fixed_cents' | 'percent_off')}
            >
              <option value="fixed_cents">直减金额（分）</option>
              <option value="percent_off">折扣百分比（1-99）</option>
            </select>
            <input
              type="number"
              min={1}
              required
              placeholder="优惠值（分或%）"
              className="rounded border px-2 py-1.5"
              value={couponValue}
              onChange={(e) => setCouponValue(Number(e.target.value))}
            />
            <input
              type="number"
              min={0}
              placeholder="门槛金额（分）"
              className="rounded border px-2 py-1.5"
              value={couponMinCents}
              onChange={(e) => setCouponMinCents(Number(e.target.value))}
            />
            <input
              type="number"
              min={1}
              placeholder="总限量（留空不限）"
              className="rounded border px-2 py-1.5"
              value={couponMaxUses}
              onChange={(e) => setCouponMaxUses(e.target.value)}
            />
            <input
              type="number"
              min={1}
              placeholder="单用户限领"
              className="rounded border px-2 py-1.5"
              value={couponPerUser}
              onChange={(e) => setCouponPerUser(Number(e.target.value))}
            />
            <input
              placeholder="活动标签 (可选)"
              className="rounded border px-2 py-1.5"
              value={couponTag}
              onChange={(e) => setCouponTag(e.target.value)}
            />
            <div className="col-span-2 md:col-span-4">
              <button
                type="submit"
                disabled={loading}
                className="rounded-md bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                新建优惠码
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2">优惠码</th>
                  <th className="px-3 py-2">优惠规则</th>
                  <th className="px-3 py-2">已核销 / 限量</th>
                  <th className="px-3 py-2">活动标签</th>
                  <th className="px-3 py-2">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {coupons.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-mono font-semibold">{c.code}</td>
                    <td className="px-3 py-2">
                      {c.discountType === 'fixed_cents'
                        ? `立减 ${centsToYuan(c.discountValue)}`
                        : `减 ${c.discountValue}%`}
                      {c.minAmountCents > 0 ? `（满 ${centsToYuan(c.minAmountCents)}）` : ''}
                    </td>
                    <td className="px-3 py-2">
                      {c.usedCount} / {c.maxUses ?? '不限'}
                    </td>
                    <td className="px-3 py-2">{c.campaignTag || '—'}</td>
                    <td className="px-3 py-2">{c.active ? '启用' : '停用'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'affiliates' && (
        <div className="space-y-4">
          <form
            onSubmit={handleUpsertAffiliate}
            className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-4 text-xs md:grid-cols-3 dark:border-slate-700"
          >
            <input
              required
              placeholder="合作方编码 (如 KOL_WANG)"
              className="rounded border px-2 py-1.5 font-mono uppercase"
              value={affCode}
              onChange={(e) => setAffCode(e.target.value)}
            />
            <input
              required
              placeholder="主播 / 渠道名称"
              className="rounded border px-2 py-1.5"
              value={affName}
              onChange={(e) => setAffName(e.target.value)}
            />
            <input
              type="number"
              min={0}
              max={5000}
              placeholder="佣金万分比 (2000 = 20%)"
              className="rounded border px-2 py-1.5"
              value={affBps}
              onChange={(e) => setAffBps(Number(e.target.value))}
            />
            <input
              placeholder="绑定下载渠道码 (可选)"
              className="rounded border px-2 py-1.5"
              value={affChannel}
              onChange={(e) => setAffChannel(e.target.value)}
            />
            <input
              placeholder="绑定专属优惠码 (可选)"
              className="rounded border px-2 py-1.5 font-mono uppercase"
              value={affCoupon}
              onChange={(e) => setAffCoupon(e.target.value)}
            />
            <input
              placeholder="备注 (可选)"
              className="rounded border px-2 py-1.5"
              value={affNotes}
              onChange={(e) => setAffNotes(e.target.value)}
            />
            <div className="col-span-2 md:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="rounded-md bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                保存分销合作方
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2">编码</th>
                  <th className="px-3 py-2">名称</th>
                  <th className="px-3 py-2">绑定优惠码 / 渠道</th>
                  <th className="px-3 py-2">佣金比例</th>
                  <th className="px-3 py-2">有效单数</th>
                  <th className="px-3 py-2">待结算 / 已结算</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {affiliates.map((a) => (
                  <tr key={a.code}>
                    <td className="px-3 py-2 font-mono font-semibold">{a.code}</td>
                    <td className="px-3 py-2">{a.partnerName}</td>
                    <td className="px-3 py-2 font-mono">
                      {a.couponCode || '—'} / {a.downloadChannelCode || '—'}
                    </td>
                    <td className="px-3 py-2">{(a.commissionBps / 100).toFixed(1)}%</td>
                    <td className="px-3 py-2">{a.totalOrders}</td>
                    <td className="px-3 py-2">
                      {centsToYuan(a.pendingCommissionCents)} /{' '}
                      {centsToYuan(a.settledCommissionCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {commissions.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800">
                  <tr>
                    <th className="px-3 py-2">合作方</th>
                    <th className="px-3 py-2">订单金额</th>
                    <th className="px-3 py-2">佣金</th>
                    <th className="px-3 py-2">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {commissions.slice(0, 30).map((cm) => (
                    <tr key={cm.id}>
                      <td className="px-3 py-2 font-mono">{cm.partnerCode}</td>
                      <td className="px-3 py-2">{centsToYuan(cm.orderAmountCents)}</td>
                      <td className="px-3 py-2 font-medium">{centsToYuan(cm.commissionCents)}</td>
                      <td className="px-3 py-2">{cm.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'reminders' && (
        <div className="space-y-3 rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-700">
          <p className="text-slate-600 dark:text-slate-300">
            扫描 7 天内即将到期的试用与付费会员（自动跳过终身版），按「试用剩 2 天 / 会员剩 7、3、1 天」发送无弹窗温和站内信，内置幂等去重，可随时手动触发或接入每日 Cron。
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunReminders()}
            className="rounded-md bg-emerald-600 px-4 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            立即扫描并发送到期提醒
          </button>
          {reminderStats && (
            <div className="text-emerald-700 dark:text-emerald-400">
              最近执行结果：扫描 {reminderStats.scannedUsers} 人，新发送{' '}
              {reminderStats.sentMessages} 条提醒。
            </div>
          )}
        </div>
      )}
    </div>
  );
};
