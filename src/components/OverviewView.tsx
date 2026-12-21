import { ArrowRight } from 'lucide-react';
import { classifyAuditRisk } from '../lib/adminLogic';
import { formatBytes, formatDateTime } from '../lib/format';
import type { AdminTab, AuditLogEntry, OverviewResponse } from '../types/admin';

interface OverviewViewProps {
  overview: OverviewResponse | null;
  recentLogs: AuditLogEntry[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (
    tab: AdminTab,
    context?: { userStatus?: string; userPlan?: string; anomaliesOnly?: boolean },
  ) => void;
}

export function OverviewView({
  overview,
  recentLogs,
  loading,
  error,
  onRetry,
  onNavigateTab,
}: OverviewViewProps) {
  if (error) {
    return (
      <div className="rounded-xl border border-[var(--xq-crimson)]/40 bg-[var(--xq-bg-surface)] p-6 text-center">
        <p className="text-[14px] font-medium text-[var(--xq-crimson)]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 min-h-[40px] rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-[13px] font-semibold text-[var(--xq-accent-fg)]"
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

  const onlineBreakdownSubtitle = overview.onlineBreakdown15m
    ? `近15分 桌面 ${overview.onlineBreakdown15m.desktop} · 小程序 ${overview.onlineBreakdown15m.weapp} · H5 ${overview.onlineBreakdown15m.h5} / 有效会话 ${overview.activeSessions.toLocaleString()}`
    : overview.sessionBreakdown
      ? `有效会话 ${overview.activeSessions.toLocaleString()} · 桌面 ${overview.sessionBreakdown.desktop} · 小程序 ${overview.sessionBreakdown.weapp} · H5 ${overview.sessionBreakdown.h5}`
      : `有效会话 ${overview.activeSessions.toLocaleString()}`;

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
    .slice(0, 5);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* 6-Card Responsive KPI Strip */}
      <section aria-label="核心运行指标">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors flex flex-col justify-between">
            <button
              type="button"
              onClick={() => onNavigateTab('users', { userStatus: '', userPlan: '' })}
              className="text-left w-full"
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
                className="text-[var(--xq-jade)] hover:underline"
              >
                正常 {overview.activeUsers}
              </button>
              <span aria-hidden="true" className="text-[var(--xq-text-muted)]">·</span>
              <button
                type="button"
                onClick={() => onNavigateTab('users', { userStatus: 'banned', userPlan: '' })}
                className={`hover:underline ${
                  overview.bannedUsers > 0
                    ? 'text-[var(--xq-crimson)]'
                    : 'text-[var(--xq-text-muted)]'
                }`}
              >
                封禁 {overview.bannedUsers}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('users', { userPlan: 'member', userStatus: '' })}
            className="text-left rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors"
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
            <div className="mt-2 text-[12px] text-[var(--xq-text-secondary)] truncate">
              象棋X 会员 · 20,000 局云额度
            </div>
          </button>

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

          <button
            type="button"
            onClick={() => onNavigateTab('sync')}
            className="text-left rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors"
          >
            <div className="text-[12px] text-[var(--xq-text-muted)]">云端同步棋谱数</div>
            <div className="mt-1.5 font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-text-primary)]">
              {overview.totalSyncedGames.toLocaleString()}
            </div>
            <div className="mt-2 font-mono-num text-[12px] text-[var(--xq-text-secondary)] truncate">
              全部同步实体 {overview.totalSyncedRecords.toLocaleString()} 条
            </div>
          </button>

          <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5">
            <div className="text-[12px] text-[var(--xq-text-muted)]">云端数据存储占用</div>
            <div className="mt-1.5 font-mono-num text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--xq-text-primary)]">
              {formatBytes(overview.totalSyncStorageBytes)}
            </div>
            <div className="mt-2 font-mono-num text-[12px] text-[var(--xq-text-secondary)] truncate">
              单局均值 {formatBytes(avgGameBytes)} · JSONB 净荷
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('codes')}
            className="text-left rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors"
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

          <button
            type="button"
            onClick={() => onNavigateTab('content')}
            className="text-left col-span-2 lg:col-span-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 hover:border-[var(--xq-border-strong)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <div className="text-[12px] text-[var(--xq-text-muted)]">
                内容与谱包发布
              </div>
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

      {/* Balanced 2-Column Lower Grid (6:4 on desktop, stacked on mobile/tablet) */}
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
            <span className="text-[12px] text-[var(--xq-text-muted)]">
              只读服务端环境配置
            </span>
          </div>

          <div className="mt-3 divide-y divide-[var(--xq-border)]">
            {flags.map((item) => (
              <div
                key={item.keyName}
                className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
              >
                <div className="min-w-0">
                  <span className="text-[var(--xq-text-primary)] font-medium">
                    {item.label}
                  </span>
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
            <h2 className="text-[15px] font-semibold text-[var(--xq-text-primary)]">
              近期关键安全事件
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('audit', { anomaliesOnly: true })}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--xq-accent)] hover:underline whitespace-nowrap"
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

                return (
                  <div key={ev.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`font-semibold shrink-0 ${riskColor}`}>{riskLabel}</span>
                        <span className="font-mono-num text-[var(--xq-text-primary)] truncate">
                          {ev.action}
                        </span>
                      </div>
                      <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)] shrink-0">
                        #{ev.id}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--xq-text-muted)] font-mono-num">
                      <span>{formatDateTime(ev.createdAt)}</span>
                      <span>·</span>
                      <span>IP {ev.ip || '—'}</span>
                      <span>·</span>
                      <span>{ev.actor}</span>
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
