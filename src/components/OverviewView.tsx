import { AlertTriangle, ArrowRight, CheckCircle2, Receipt, ShieldAlert, Wallet } from 'lucide-react';
import { classifyAuditRisk } from '../lib/adminLogic';
import { formatBytes, formatDateTime, truncateId } from '../lib/format';
import type { AdminTab, AuditLogEntry, OverviewResponse } from '../types/admin';

export interface OverviewNavContext {
  userStatus?: string;
  userPlan?: string;
  orderSubTab?: 'orders' | 'skus';
  orderStatus?: string;
  commercialSubTab?: 'plans' | 'coupons' | 'affiliates' | 'reminders';
  anomaliesOnly?: boolean;
  auditQuery?: string;
}

interface OverviewViewProps {
  overview: OverviewResponse | null;
  recentLogs: AuditLogEntry[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: AdminTab, context?: OverviewNavContext) => void;
  onInspectUser: (userId: string) => void;
}

function formatYuanFromCents(cents: number): string {
  return `¥${(cents / 100).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function OverviewView({
  overview,
  recentLogs,
  loading,
  error,
  onRetry,
  onNavigateTab,
  onInspectUser,
}: OverviewViewProps) {
  if (error) {
    return (
      <div className="rounded-xl border border-[var(--xq-crimson)]/40 bg-[var(--xq-bg-surface)] p-6 text-center">
        <p className="text-[14px] font-medium text-[var(--xq-crimson)]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 min-h-[40px] rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-[13px] font-semibold text-[var(--xq-accent-fg)] cursor-pointer"
        >
          重新加载总览
        </button>
      </div>
    );
  }

  if (loading && !overview) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-[108px] rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 animate-pulse"
            >
              <div className="h-3 w-20 rounded bg-[var(--xq-bg-elevated)]" />
              <div className="mt-4 h-7 w-28 rounded bg-[var(--xq-bg-elevated)]" />
              <div className="mt-3 h-3 w-36 rounded bg-[var(--xq-bg-elevated)]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!overview) return null;

  const memberRate =
    overview.totalUsers > 0
      ? ((overview.activeMembers / overview.totalUsers) * 100).toFixed(1)
      : '0.0';
  const redeemRate =
    overview.totalRedeemCodes > 0
      ? Math.round((overview.usedRedeemCodes / overview.totalRedeemCodes) * 1000) / 10
      : 0;
  const avgGameBytes =
    overview.totalSyncedGames > 0
      ? Math.round(overview.totalSyncStorageBytes / overview.totalSyncedGames)
      : 0;

  const yearlyMembers = overview.yearlyMembers ?? 0;
  const lifetimeMembers = overview.lifetimeMembers ?? 0;
  const expiringSoonMembers = overview.expiringSoonMembers ?? 0;
  const paidOrdersCount = overview.paidOrdersCount ?? 0;
  const paidAmountCents = overview.paidAmountCents ?? 0;
  const paidAmount7dCents = overview.paidAmount7dCents ?? 0;
  const awaitingApprovalOrders = overview.awaitingApprovalOrders ?? 0;
  const pendingCommissionsCount = overview.pendingCommissionsCount ?? 0;
  const pendingCommissionsCents = overview.pendingCommissionsCents ?? 0;
  const recentAnomalies24h = overview.recentAnomalies24h ?? 0;

  const memberBreakdownSubtitle =
    overview.yearlyMembers !== undefined || overview.expiringSoonMembers !== undefined
      ? `年卡/终身 ${yearlyMembers} · 终身 ${lifetimeMembers} · 7天内到期 ${expiringSoonMembers}`
      : '点击查看全部有效会员明细';

  const onlineBreakdownSubtitle = overview.onlineBreakdown15m
    ? `近15分 桌面 ${overview.onlineBreakdown15m.desktop} · 小程序 ${overview.onlineBreakdown15m.weapp} · H5 ${overview.onlineBreakdown15m.h5} / 有效会话 ${overview.activeSessions.toLocaleString()}`
    : overview.sessionBreakdown
      ? `有效会话 ${overview.activeSessions.toLocaleString()} · 桌面 ${overview.sessionBreakdown.desktop} · 小程序 ${overview.sessionBreakdown.weapp} · H5 ${overview.sessionBreakdown.h5}`
      : `有效会话 ${overview.activeSessions.toLocaleString()}`;

  const urgentItems: {
    id: string;
    label: string;
    detail: string;
    tone: 'crimson' | 'amber' | 'celadon';
    onClick: () => void;
  }[] = [];

  if (awaitingApprovalOrders > 0) {
    urgentItems.push({
      id: 'orders',
      label: `${awaitingApprovalOrders} 笔订单待核销`,
      detail: '立即审核',
      tone: 'celadon',
      onClick: () =>
        onNavigateTab('orders', { orderSubTab: 'orders', orderStatus: 'awaiting_approval' }),
    });
  }
  if (pendingCommissionsCount > 0) {
    urgentItems.push({
      id: 'commissions',
      label: `${pendingCommissionsCount} 笔推广佣金待结算（${formatYuanFromCents(pendingCommissionsCents)}）`,
      detail: '去结算',
      tone: 'amber',
      onClick: () => onNavigateTab('commercialization', { commercialSubTab: 'affiliates' }),
    });
  }
  if (expiringSoonMembers > 0) {
    urgentItems.push({
      id: 'expiring',
      label: `${expiringSoonMembers} 位会员 7 天内到期`,
      detail: '查看名单',
      tone: 'amber',
      onClick: () => onNavigateTab('users', { userPlan: 'expiring_soon', userStatus: '' }),
    });
  }
  if (recentAnomalies24h > 0) {
    urgentItems.push({
      id: 'anomalies',
      label: `近 24h 产生 ${recentAnomalies24h} 次安全异常拦截`,
      detail: '排查日志',
      tone: 'crimson',
      onClick: () => onNavigateTab('audit', { anomaliesOnly: true }),
    });
  }

  const flags: { label: string; keyName: string; enabled: boolean; activeText: string; offText: string }[] = [
    {
      label: '管理台访问模式',
      keyName: 'accessMode',
      enabled: true,
      activeText: overview.accessMode === 'loopback' ? '仅本地隧道' : '公网纵深防护',
      offText: '公网模式',
    },
    {
      label: '微信小程序凭据',
      keyName: 'WX_APPID',
      enabled: overview.wxConfigured,
      activeText: '已配置',
      offText: '未配置',
    },
    {
      label: '邮件 SMTP 服务',
      keyName: 'SMTP_HOST',
      enabled: overview.smtpConfigured,
      activeText: '已配置',
      offText: '未配置',
    },
    {
      label: '云同步总开关',
      keyName: 'syncEnabled',
      enabled: overview.features.syncEnabled,
      activeText: '已开启',
      offText: '已关闭',
    },
    {
      label: '微信一键登录',
      keyName: 'weappLoginEnabled',
      enabled: overview.features.weappLoginEnabled,
      activeText: '已开启',
      offText: '已关闭',
    },
    {
      label: '桌面扫码登录',
      keyName: 'qrWeappLoginEnabled',
      enabled: overview.features.qrWeappLoginEnabled,
      activeText: '已开启',
      offText: '已关闭',
    },
    {
      label: '邮箱验证码登录',
      keyName: 'emailLoginEnabled',
      enabled: overview.features.emailLoginEnabled,
      activeText: '已开启',
      offText: '已关闭',
    },
    {
      label: '客户端兑换码入口',
      keyName: 'redeemUiEnabled',
      enabled: overview.features.redeemUiEnabled,
      activeText: '已开启',
      offText: '已关闭',
    },
  ];

  const keyEvents = recentLogs
    .filter((l) => classifyAuditRisk(l.action) !== 'normal')
    .concat(recentLogs.filter((l) => classifyAuditRisk(l.action) === 'normal'))
    .slice(0, 6);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Operational Action / Alert Strip */}
      {urgentItems.length > 0 ? (
        <section
          aria-label="运维待办提醒"
          className="rounded-xl border border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)]/50 p-3.5 sm:p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--xq-amber)] shrink-0 mr-1">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <span>当前待办</span>
            </span>
            {urgentItems.map((item) => {
              const cls =
                item.tone === 'crimson'
                  ? 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                  : item.tone === 'celadon'
                    ? 'border-[var(--xq-celadon)]/40 bg-[var(--xq-celadon-soft)] text-[var(--xq-celadon)]'
                    : 'border-[var(--xq-amber)]/40 bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)]';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium hover:brightness-105 transition-all cursor-pointer ${cls}`}
                >
                  <span>{item.label}</span>
                  <span className="inline-flex items-center gap-0.5 font-semibold underline decoration-dotted">
                    {item.detail}
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--xq-jade)]/25 bg-[var(--xq-jade-soft)]/35 px-4 py-2.5 text-[12px] text-[var(--xq-jade)]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>暂无紧急待核销订单、待结算佣金或近 24 小时安全异常</span>
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('orders', { orderSubTab: 'orders' })}
            className="inline-flex items-center gap-1 font-medium hover:underline whitespace-nowrap cursor-pointer"
          >
            <span>查看订单</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Core KPI Strip */}
      <section aria-label="核心运行指标">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {/* 1. Users */}
          <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors flex flex-col justify-between">
            <button
              type="button"
              onClick={() => onNavigateTab('users', { userStatus: '', userPlan: '' })}
              className="text-left w-full cursor-pointer"
            >
              <div className="text-[12px] text-[var(--xq-text-muted)]">注册总用户</div>
              <div className="mt-1.5 font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-text-primary)]">
                {overview.totalUsers.toLocaleString()}
              </div>
            </button>
            <div className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[12px] text-[var(--xq-text-secondary)]">
              <button
                type="button"
                onClick={() => onNavigateTab('users', { userStatus: 'active', userPlan: '' })}
                className="text-[var(--xq-jade)] hover:underline cursor-pointer"
              >
                正常 {overview.activeUsers}
              </button>
              <span aria-hidden="true" className="text-[var(--xq-text-muted)]">·</span>
              <button
                type="button"
                onClick={() => onNavigateTab('users', { userStatus: 'banned', userPlan: '' })}
                className={`hover:underline cursor-pointer ${
                  overview.bannedUsers > 0
                    ? 'text-[var(--xq-crimson)]'
                    : 'text-[var(--xq-text-muted)]'
                }`}
              >
                封禁 {overview.bannedUsers}
              </button>
            </div>
          </div>

          {/* 2. Active Members */}
          <button
            type="button"
            onClick={() => onNavigateTab('users', { userPlan: 'member', userStatus: '' })}
            className="text-left rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors cursor-pointer"
          >
            <div className="text-[12px] text-[var(--xq-text-muted)]">当前有效会员</div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-accent)]">
                {overview.activeMembers.toLocaleString()}
              </span>
              <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                {memberRate}%
              </span>
            </div>
            <div
              title={memberBreakdownSubtitle}
              className="mt-2 font-mono-num text-[12px] text-[var(--xq-text-secondary)] truncate"
            >
              {memberBreakdownSubtitle}
            </div>
          </button>

          {/* 3. Revenue & Orders */}
          <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors flex flex-col justify-between">
            <button
              type="button"
              onClick={() => onNavigateTab('orders', { orderSubTab: 'orders', orderStatus: 'paid' })}
              className="text-left w-full cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--xq-text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>累计实收营收</span>
                </span>
                <span className="font-mono-num text-[var(--xq-jade)]">
                  近7天 {formatYuanFromCents(paidAmount7dCents)}
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-jade)]">
                  {formatYuanFromCents(paidAmountCents)}
                </span>
                <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                  {paidOrdersCount} 笔
                </span>
              </div>
            </button>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 text-[12px]">
              <button
                type="button"
                onClick={() =>
                  onNavigateTab('orders', {
                    orderSubTab: 'orders',
                    orderStatus: awaitingApprovalOrders > 0 ? 'awaiting_approval' : 'all',
                  })
                }
                className={`hover:underline cursor-pointer ${
                  awaitingApprovalOrders > 0
                    ? 'font-semibold text-[var(--xq-celadon)]'
                    : 'text-[var(--xq-text-secondary)]'
                }`}
              >
                待核销 {awaitingApprovalOrders}
              </button>
              <span aria-hidden="true" className="text-[var(--xq-text-muted)]">·</span>
              <button
                type="button"
                onClick={() =>
                  onNavigateTab('commercialization', { commercialSubTab: 'affiliates' })
                }
                className={`inline-flex items-center gap-1 hover:underline cursor-pointer ${
                  pendingCommissionsCount > 0
                    ? 'font-semibold text-[var(--xq-amber)]'
                    : 'text-[var(--xq-text-secondary)]'
                }`}
              >
                <Wallet className="h-3 w-3" aria-hidden="true" />
                <span>待结佣金 {pendingCommissionsCount}</span>
              </button>
            </div>
          </div>

          {/* 4. Online & Sessions */}
          <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5">
            <div className="text-[12px] text-[var(--xq-text-muted)]">当前在线 · 有效会话</div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-jade)]">
                {(overview.onlineUsers15m ?? 0).toLocaleString()}
              </span>
              <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                在线 · 24h活跃 {(overview.activeUsers24h ?? 0).toLocaleString()}
              </span>
            </div>
            <div
              title={onlineBreakdownSubtitle}
              className="mt-2 text-[12px] text-[var(--xq-text-secondary)] truncate"
            >
              {onlineBreakdownSubtitle}
            </div>
          </div>

          {/* 5. Synced Games & Storage */}
          <button
            type="button"
            onClick={() => onNavigateTab('sync')}
            className="text-left rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--xq-text-muted)]">
              <span>云端同步棋谱</span>
              <span className="font-mono-num text-[var(--xq-text-secondary)]">
                {formatBytes(overview.totalSyncStorageBytes)}
              </span>
            </div>
            <div className="mt-1.5 font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-text-primary)]">
              {overview.totalSyncedGames.toLocaleString()}
            </div>
            <div className="mt-2 font-mono-num text-[12px] text-[var(--xq-text-secondary)] truncate">
              共 {overview.totalSyncedRecords.toLocaleString()} 条实体 · 单局均 {formatBytes(avgGameBytes)}
            </div>
          </button>

          {/* 6. Redeem Codes */}
          <button
            type="button"
            onClick={() => onNavigateTab('codes')}
            className="text-left rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--xq-text-muted)]">
              <span>兑换码核销率</span>
              <span className="font-mono-num text-[var(--xq-text-secondary)]">{redeemRate}%</span>
            </div>
            <div className="mt-1.5 font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-text-primary)]">
              {overview.usedRedeemCodes} / {overview.totalRedeemCodes}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--xq-bg-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--xq-accent-bg)] transition-all duration-200"
                style={{ width: `${Math.min(100, redeemRate)}%` }}
              />
            </div>
          </button>

          {/* Full-width Content Hub Card */}
          <button
            type="button"
            onClick={() => onNavigateTab('content')}
            className="text-left col-span-2 lg:col-span-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
          >
            <div>
              <div className="text-[12px] text-[var(--xq-text-muted)]">内容与谱包发布</div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="text-[13px] text-[var(--xq-text-secondary)]">
                  已发布谱包{' '}
                  <strong className="font-mono-num text-[20px] font-semibold text-[var(--xq-text-primary)]">
                    {overview.publishedPacks ?? 0}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-[var(--xq-text-muted)]">·</span>
                <span className="text-[13px] text-[var(--xq-text-secondary)]">
                  轮播题库{' '}
                  <strong className="font-mono-num text-[20px] font-semibold text-[var(--xq-jade)]">
                    {overview.enabledPoolPuzzles ?? 0}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-[var(--xq-text-muted)]">·</span>
                <span className="text-[13px] text-[var(--xq-text-secondary)]">
                  节日特辑{' '}
                  <strong className="font-mono-num text-[20px] font-semibold text-[var(--xq-amber)]">
                    {overview.publishedDailyPuzzles ?? 0}
                  </strong>
                </span>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--xq-accent)] whitespace-nowrap shrink-0">
              <span>进入内容发布工作台</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </div>
          </button>
        </div>
      </section>

      {/* Balanced 2-Column Lower Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
        {/* Left: Gateway Policy & Capabilities Matrix */}
        <section
          aria-label="网关能力与安全策略"
          className="xl:col-span-7 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[var(--xq-border)]">
            <h2 className="text-[15px] font-semibold text-[var(--xq-text-primary)]">
              网关能力与安全策略矩阵
            </h2>
            <span className="text-[12px] text-[var(--xq-text-muted)]">只读服务端环境配置</span>
          </div>

          <div className="mt-3 divide-y divide-[var(--xq-border)]">
            {flags.map((item) => (
              <div
                key={item.keyName}
                className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
              >
                <div className="min-w-0">
                  <span className="text-[var(--xq-text-primary)] font-medium">{item.label}</span>
                  <span className="hidden sm:inline font-mono-num text-[11px] text-[var(--xq-text-muted)] ml-2">
                    {item.keyName}
                  </span>
                </div>
                <span
                  className={`font-mono-num text-[12px] font-medium shrink-0 ${
                    item.enabled ? 'text-[var(--xq-jade)]' : 'text-[var(--xq-text-muted)]'
                  }`}
                >
                  {item.enabled ? item.activeText : item.offText}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Right: Recent High-Sensitivity Security Events */}
        <section
          aria-label="近期关键安全事件"
          className="xl:col-span-5 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--xq-border)]">
            <h2 className="text-[15px] font-semibold text-[var(--xq-text-primary)] inline-flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-[var(--xq-accent)]" aria-hidden="true" />
              <span>近期关键安全事件</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('audit', { anomaliesOnly: true })}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--xq-accent)] hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>查看全部审计</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 divide-y divide-[var(--xq-border)] flex-1">
            {keyEvents.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-[var(--xq-text-muted)]">
                暂无关键安全事件记录
              </p>
            ) : (
              keyEvents.map((ev) => {
                const risk = classifyAuditRisk(ev.action);
                const riskLabel =
                  risk === 'anomaly' ? '异常拦截' : risk === 'sensitive' ? '高危变更' : '常规';
                const riskColor =
                  risk === 'anomaly'
                    ? 'text-[var(--xq-crimson)]'
                    : risk === 'sensitive'
                      ? 'text-[var(--xq-amber)]'
                      : 'text-[var(--xq-text-muted)]';
                const ip = ev.ip || String(ev.detail?.clientIp || '');

                return (
                  <div key={ev.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`font-semibold shrink-0 ${riskColor}`}>{riskLabel}</span>
                        <button
                          type="button"
                          onClick={() => onNavigateTab('audit', { auditQuery: ev.action })}
                          title={`在审计日志中筛选 ${ev.action}`}
                          className="font-mono-num text-[var(--xq-text-primary)] hover:text-[var(--xq-accent)] hover:underline truncate text-left cursor-pointer"
                        >
                          {ev.action}
                        </button>
                      </div>
                      <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)] shrink-0">
                        #{ev.id}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--xq-text-muted)] font-mono-num">
                      <span>{formatDateTime(ev.createdAt)}</span>
                      <span>·</span>
                      {ip ? (
                        <button
                          type="button"
                          onClick={() => onNavigateTab('audit', { auditQuery: ip })}
                          title={`按来源 IP ${ip} 下钻审计日志`}
                          className="text-[var(--xq-text-secondary)] hover:text-[var(--xq-accent)] hover:underline cursor-pointer"
                        >
                          IP {ip}
                        </button>
                      ) : (
                        <span>IP —</span>
                      )}
                      <span>·</span>
                      <span>{ev.actor}</span>
                      {ev.userId && (
                        <>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => onInspectUser(ev.userId!)}
                            title={`打开用户 ${ev.userId} 档案`}
                            className="text-[var(--xq-celadon)] hover:underline cursor-pointer"
                          >
                            用户 {truncateId(ev.userId, 8, 4)}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
