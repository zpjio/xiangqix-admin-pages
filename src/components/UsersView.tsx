import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  Coins,
  Copy,
  Gift,
  Pencil,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { calculateAdminGrantPreview } from '../lib/adminLogic';
import {
  formatBytes,
  formatDateShort,
  formatDateTime,
  formatPlatformLabel,
  formatProviderName,
  getDaysRemaining,
  truncateId,
} from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type {
  AdminUserPlanFilter,
  AdminUserSort,
  AdminUserSummary,
  AdminUsersStats,
  ToastItem,
  UserDetailResponse,
} from '../types/admin';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
import { ResponsiveDrawer } from './ResponsiveDrawer';

interface UsersViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  initialStatusFilter?: string;
  initialPlanFilter?: string;
  onClearInitialFilters?: () => void;
  externalOpenUserId?: string | null;
  onClearExternalUser?: () => void;
  onJumpToSync: (userId: string) => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onDataMutated: () => void;
}

const PAGE_SIZE = 50;

const PLAN_FILTER_OPTIONS: Array<{ val: AdminUserPlanFilter; label: string }> = [
  { val: '', label: '全部等级' },
  { val: 'member', label: '全部会员' },
  { val: 'member_only', label: '月/季卡' },
  { val: 'member_yearly', label: '年卡/终身' },
  { val: 'lifetime', label: '永久会员' },
  { val: 'expiring_soon', label: '7天到期' },
  { val: 'free', label: '免费' },
];

const SORT_OPTIONS: Array<{ val: AdminUserSort; label: string }> = [
  { val: 'created_desc', label: '按注册时间（最新）' },
  { val: 'expires_asc', label: '按到期时间（最快）' },
  { val: 'games_desc', label: '按云棋谱数（最多）' },
  { val: 'devices_desc', label: '按在线设备（最多）' },
];

function formatEntitlementSource(source: string): string {
  switch (source) {
    case 'admin':
    case 'admin_grant':
      return '管理员赠送';
    case 'redeem':
    case 'redeem_code':
      return '兑换码核销';
    case 'purchase':
    case 'billing':
    case 'wechat':
    case 'alipay':
    case 'iap':
      return '订单购买';
    case 'referral':
      return '邀请奖励';
    case 'trial':
      return '试用赠送';
    default:
      return source;
  }
}

export function UsersView({
  api,
  refreshSignal,
  initialStatusFilter,
  initialPlanFilter,
  onClearInitialFilters,
  externalOpenUserId,
  onClearExternalUser,
  onJumpToSync,
  onNotify,
  onDataMutated,
}: UsersViewProps) {
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [planFilter, setPlanFilter] = useState<string>(initialPlanFilter || '');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter || '');
  const [sortBy, setSortBy] = useState<AdminUserSort>('created_desc');
  const [page, setPage] = useState(1);

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<AdminUsersStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // User Detail Drawer
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Inline Nickname Edit inside Detail Drawer
  const [editingNickname, setEditingNickname] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [nicknameSaving, setNicknameSaving] = useState(false);

  // Inline AI Credits Adjustment inside Detail Drawer
  const [creditsPanelOpen, setCreditsPanelOpen] = useState(false);
  const [creditsDelta, setCreditsDelta] = useState<number>(100);
  const [creditsReason, setCreditsReason] = useState('');
  const [creditsSubmitting, setCreditsSubmitting] = useState(false);

  // Collapsible read-only mobile active points ledger inside Detail Drawer
  const [mobileLedgerExpanded, setMobileLedgerExpanded] = useState(false);

  // Grant Modal
  const [grantTarget, setGrantTarget] = useState<AdminUserSummary | null>(null);
  const [grantPlanCode, setGrantPlanCode] = useState<'member' | 'member_yearly'>('member_yearly');
  const [grantLifetime, setGrantLifetime] = useState(false);
  const [grantDays, setGrantDays] = useState<number>(365);
  const [grantNote, setGrantNote] = useState('');
  const [grantSubmitting, setGrantSubmitting] = useState(false);

  // Confirm Dialog
  const [confirmState, setConfirmState] = useState<Omit<ConfirmDialogProps, 'onCancel'> | null>(
    null,
  );
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  // Reset to page 1 when filters/search/sort change
  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, planFilter, statusFilter, sortBy]);

  useEffect(() => {
    let applied = false;
    if (initialStatusFilter !== undefined) {
      setStatusFilter(initialStatusFilter);
      applied = true;
    }
    if (initialPlanFilter !== undefined) {
      setPlanFilter(initialPlanFilter);
      applied = true;
    }
    if (applied) {
      setPage(1);
      onClearInitialFilters?.();
    }
  }, [initialStatusFilter, initialPlanFilter, onClearInitialFilters]);

  useEffect(() => {
    if (!grantTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !grantSubmitting) {
        setGrantTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [grantTarget, grantSubmitting]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getUsers({
        q: debouncedQuery || undefined,
        plan: planFilter || undefined,
        status: statusFilter || undefined,
        sort: sortBy,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      setUsers(res.users || []);
      setTotal(typeof res.total === 'number' ? res.total : (res.users || []).length);
      if (res.stats) {
        setStats(res.stats);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载用户列表失败');
    } finally {
      setLoading(false);
    }
  }, [api, debouncedQuery, planFilter, statusFilter, sortBy, page]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers, refreshSignal]);

  const loadUserDetail = useCallback(
    async (uid: string) => {
      setDetailLoading(true);
      try {
        const d = await api.getUserDetail(uid);
        setDetail(d);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : '获取用户档案失败', 'error');
      } finally {
        setDetailLoading(false);
      }
    },
    [api, onNotify],
  );

  useEffect(() => {
    if (selectedUserId) {
      setEditingNickname(false);
      setCreditsPanelOpen(false);
      setCreditsReason('');
      setMobileLedgerExpanded(false);
      loadUserDetail(selectedUserId);
    } else {
      setDetail(null);
      setEditingNickname(false);
      setCreditsPanelOpen(false);
      setMobileLedgerExpanded(false);
    }
  }, [selectedUserId, loadUserDetail]);

  useEffect(() => {
    if (externalOpenUserId) {
      setSelectedUserId(externalOpenUserId);
      onClearExternalUser?.();
    }
  }, [externalOpenUserId, onClearExternalUser]);

  const openGrantModal = (u: AdminUserSummary) => {
    setGrantTarget(u);
    // Default to matching tier if currently on member, otherwise Pro 年卡
    if (u.planCode === 'member') {
      setGrantPlanCode('member');
      setGrantDays(30);
    } else {
      setGrantPlanCode('member_yearly');
      setGrantDays(365);
    }
    setGrantLifetime(false);
    setGrantNote('');
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(text);
      setTimeout(() => setCopiedId((prev) => (prev === text ? null : prev)), 1800);
    } catch {
      onNotify('剪贴板写入失败，请手动复制', 'warning');
    }
  };

  const handleGrantSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!grantTarget) return;
    if (!grantLifetime && (!Number.isFinite(grantDays) || grantDays < 1 || grantDays > 36500)) {
      onNotify('请输入 1 至 36500 之间的有效会员天数', 'error');
      return;
    }
    setGrantSubmitting(true);
    try {
      const durationDays = grantLifetime ? null : Math.floor(grantDays);
      await api.grantEntitlement(grantTarget.userId, {
        planCode: grantPlanCode,
        durationDays,
        note: grantNote.trim() || undefined,
      });
      const planLabel = grantPlanCode === 'member_yearly' ? 'Pro 年卡/终身' : 'Pro 月/季卡';
      onNotify(
        durationDays === null
          ? `已为用户「${grantTarget.nickname}」开通永久 ${planLabel} 权益`
          : `已为用户「${grantTarget.nickname}」开通/顺延 ${durationDays} 天 ${planLabel}`,
        'success',
      );
      const targetUid = grantTarget.userId;
      setGrantTarget(null);
      setGrantNote('');
      await loadUsers();
      if (selectedUserId === targetUid) {
        await loadUserDetail(targetUid);
      }
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '赠送会员失败', 'error');
    } finally {
      setGrantSubmitting(false);
    }
  };

  const handleSaveNickname = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const clean = nicknameDraft.trim();
    if (!clean || clean.length > 32) {
      onNotify('昵称长度需在 1 ~ 32 个字符之间', 'error');
      return;
    }
    if (clean === detail.user.nickname) {
      setEditingNickname(false);
      return;
    }
    setNicknameSaving(true);
    try {
      await api.updateUserNickname(detail.user.userId, clean);
      onNotify(`已将用户昵称更新为「${clean}」`, 'success');
      setEditingNickname(false);
      await Promise.all([loadUsers(), loadUserDetail(detail.user.userId)]);
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新昵称失败', 'error');
    } finally {
      setNicknameSaving(false);
    }
  };

  const handleAdjustCredits = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const delta = Math.trunc(creditsDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      onNotify('积分变动值不能为 0', 'error');
      return;
    }
    const reason = creditsReason.trim();
    if (!reason || reason.length > 120) {
      onNotify('请填写 1 ~ 120 字的变动原因（将写入审计日志）', 'error');
      return;
    }
    setCreditsSubmitting(true);
    try {
      const res = await api.adjustUserCredits(detail.user.userId, { delta, reason });
      onNotify(
        `已为「${detail.user.nickname}」${delta > 0 ? `增加 ${delta}` : `扣减 ${Math.abs(delta)}`} 积分，当前余额 ${res.balanceAfter}`,
        'success',
      );
      setCreditsReason('');
      setCreditsPanelOpen(false);
      await Promise.all([loadUsers(), loadUserDetail(detail.user.userId)]);
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '调整积分失败', 'error');
    } finally {
      setCreditsSubmitting(false);
    }
  };

  const requestBanToggle = (u: UserDetailResponse['user'], activeSessionsCount: number) => {
    const isBanned = u.status === 'banned';
    setConfirmState({
      open: true,
      title: isBanned ? `确认解封账号「${u.nickname}」` : `确认封禁账号「${u.nickname}」`,
      description: isBanned
        ? '解封后该用户可恢复登录与云端同步权限，原有历史权益不受影响。'
        : '封禁将立即阻断该用户所有登录、云同步与兑换码核销请求，并强制吊销在线会话。',
      impacts: isBanned
        ? [`目标 UUID：${u.userId}`, '操作将自动写入安全审计日志']
        : [
            `目标 UUID：${u.userId}`,
            `将同步吊销当前在线的 ${activeSessionsCount} 台设备会话`,
            '该高危操作将永久记录于安全审计日志',
          ],
      danger: !isBanned,
      confirmLabel: isBanned ? '确认解封' : '确认封禁并踢下线',
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          await api.updateUserStatus(u.userId, isBanned ? 'active' : 'banned');
          onNotify(
            isBanned ? `已解封用户「${u.nickname}」` : `已封禁用户「${u.nickname}」并清理在线会话`,
            'success',
          );
          setConfirmState(null);
          await Promise.all([loadUsers(), loadUserDetail(u.userId)]);
          onDataMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : '更新账号状态失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const requestRevokeEntitlement = (userId: string, entitlementId: string, sourceLabel: string) => {
    setConfirmState({
      open: true,
      title: '确认立即终止该条会员权益',
      description: '终止后该条权益将立即标记失效，若无其他生效权益，账号将回退为免费版。',
      impacts: [`权益编号：${entitlementId}`, `权益来源：${sourceLabel}`],
      danger: true,
      confirmLabel: '确认立即终止',
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          await api.revokeEntitlement(userId, entitlementId);
          onNotify('已终止目标会员权益', 'success');
          setConfirmState(null);
          await Promise.all([loadUsers(), loadUserDetail(userId)]);
          onDataMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : '终止权益失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const requestKickSession = (userId: string, sessionId: string, deviceName: string) => {
    setConfirmState({
      open: true,
      title: '将该设备踢下线',
      description: `确认吊销设备「${deviceName}」的登录会话？该设备下次请求需重新认证。`,
      danger: false,
      confirmLabel: '确认踢下线',
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          await api.kickSession(userId, sessionId);
          onNotify(`已将设备「${deviceName}」踢下线`, 'success');
          setConfirmState(null);
          await Promise.all([loadUsers(), loadUserDetail(userId)]);
          onDataMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : '踢下线失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const requestKickAllSessions = (userId: string, sessions: UserDetailResponse['sessions']) => {
    setConfirmState({
      open: true,
      title: `批量踢下线全部 ${sessions.length} 台在线设备`,
      description: '将逐一吊销该账号下所有活跃登录会话，适合账号异常登录后的紧急止损。',
      impacts: sessions.map((s) => `${s.deviceName} (${formatPlatformLabel(s.platform)} v${s.appVersion})`),
      danger: true,
      confirmLabel: '全部踢下线',
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          await Promise.all(sessions.map((s) => api.kickSession(userId, s.sessionId)));
          onNotify(`已清空该用户的 ${sessions.length} 台在线设备会话`, 'success');
          setConfirmState(null);
          await Promise.all([loadUsers(), loadUserDetail(userId)]);
          onDataMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : '批量踢下线失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const renderPlanSummary = (u: AdminUserSummary) => {
    if (u.planCode === 'free') {
      return <span className="text-[12px] text-[var(--xq-text-muted)]">免费账号</span>;
    }
    const planLabel = u.planCode === 'member_yearly' ? 'Pro 年卡/终身' : 'Pro 月/季卡';
    if (u.planExpiresAt === null) {
      return (
        <div>
          <div className="text-[12px] font-semibold text-[var(--xq-accent)]">{planLabel}</div>
          <div className="font-mono-num text-[11px] mt-0.5 text-[var(--xq-jade)] font-medium">
            永久有效
          </div>
        </div>
      );
    }
    const daysLeft = getDaysRemaining(u.planExpiresAt);
    const expiringSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 7;
    return (
      <div>
        <div className="text-[12px] font-semibold text-[var(--xq-accent)]">{planLabel}</div>
        <div
          className={`font-mono-num text-[11px] mt-0.5 ${
            expiringSoon ? 'text-[var(--xq-amber)] font-medium' : 'text-[var(--xq-text-muted)]'
          }`}
        >
          至 {formatDateShort(u.planExpiresAt)}
          {expiringSoon && `（余 ${daysLeft} 天）`}
        </div>
      </div>
    );
  };

  const grantPreview = grantTarget
    ? calculateAdminGrantPreview(
        grantTarget.planCode,
        grantTarget.planExpiresAt,
        grantPlanCode,
        grantLifetime ? null : Number.isFinite(grantDays) ? grantDays : 1,
      )
    : null;

  const hasFilters = Boolean(queryInput.trim() || planFilter || statusFilter || sortBy !== 'created_desc');
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const renderPagination = () => {
    if (total <= PAGE_SIZE && page === 1) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-2.5 text-[12px]">
        <span className="font-mono-num text-[var(--xq-text-muted)]">
          第 {page} / {totalPages} 页 · 共 {total} 位用户（每页 {PAGE_SIZE} 条）
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>上一页</span>
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40"
          >
            <span>下一页</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Global KPI & Quick-Filter Strip */}
      {stats && (
        <section aria-label="用户与会员概览指标" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setPlanFilter('');
              setStatusFilter('');
              setSortBy('created_desc');
            }}
            className={`rounded-xl border p-3 text-left transition-colors ${
              !planFilter && !statusFilter
                ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
            }`}
          >
            <div className="text-[11px] text-[var(--xq-text-muted)]">注册总用户</div>
            <div className="mt-1 font-mono-num text-[20px] font-semibold text-[var(--xq-text-primary)]">
              {stats.totalUsers}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlanFilter('member');
              setStatusFilter('');
            }}
            className={`rounded-xl border p-3 text-left transition-colors ${
              planFilter === 'member'
                ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
            }`}
          >
            <div className="text-[11px] text-[var(--xq-text-muted)]">当前活跃会员</div>
            <div className="mt-1 font-mono-num text-[20px] font-semibold text-[var(--xq-accent)]">
              {stats.activeMembers}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlanFilter('member_yearly');
              setStatusFilter('');
            }}
            className={`rounded-xl border p-3 text-left transition-colors ${
              planFilter === 'member_yearly'
                ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
            }`}
          >
            <div className="text-[11px] text-[var(--xq-text-muted)]">Pro 年卡 / 终身</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono-num text-[20px] font-semibold text-[var(--xq-jade)]">
                {stats.yearlyMembers}
              </span>
              {stats.lifetimeMembers > 0 && (
                <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                  含永久 {stats.lifetimeMembers}
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlanFilter('expiring_soon');
              setStatusFilter('');
              setSortBy('expires_asc');
            }}
            className={`rounded-xl border p-3 text-left transition-colors ${
              planFilter === 'expiring_soon'
                ? 'border-[var(--xq-amber)] bg-[var(--xq-amber)]/10'
                : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
            }`}
          >
            <div className="text-[11px] text-[var(--xq-text-muted)]">7天内即将到期</div>
            <div
              className={`mt-1 font-mono-num text-[20px] font-semibold ${
                stats.expiringSoonMembers > 0
                  ? 'text-[var(--xq-amber)]'
                  : 'text-[var(--xq-text-primary)]'
              }`}
            >
              {stats.expiringSoonMembers}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlanFilter('');
              setStatusFilter('banned');
            }}
            className={`col-span-2 sm:col-span-1 rounded-xl border p-3 text-left transition-colors ${
              statusFilter === 'banned'
                ? 'border-[var(--xq-crimson)] bg-[var(--xq-crimson-soft)]'
                : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
            }`}
          >
            <div className="text-[11px] text-[var(--xq-text-muted)]">已封禁账号</div>
            <div
              className={`mt-1 font-mono-num text-[20px] font-semibold ${
                stats.bannedUsers > 0 ? 'text-[var(--xq-crimson)]' : 'text-[var(--xq-text-primary)]'
              }`}
            >
              {stats.bannedUsers}
            </div>
          </button>
        </section>
      )}

      {/* Search, Plan/Status Filter & Sort Toolbar */}
      <section
        aria-label="用户筛选工具栏"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--xq-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setDebouncedQuery(queryInput.trim());
                }
              }}
              aria-label="搜索用户昵称、邮箱、OpenID 或 UUID"
              placeholder="搜索昵称 / 邮箱 / 微信 OpenID / UUID（回车立即搜索）"
              className="w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-8 py-2 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  setDebouncedQuery('');
                }}
                aria-label="清空搜索关键词"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status segmented filter */}
            <div
              role="group"
              aria-label="按账号状态筛选"
              className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
            >
              {[
                { val: '', label: '全部状态' },
                { val: 'active', label: '正常' },
                { val: 'banned', label: '已封禁' },
              ].map((opt) => (
                <button
                  key={opt.val || 'all'}
                  type="button"
                  onClick={() => setStatusFilter(opt.val)}
                  className={`min-h-[34px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === opt.val
                      ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                      : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Sort selector */}
            <select
              aria-label="排序方式"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as AdminUserSort)}
              className="min-h-[36px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.val} value={opt.val}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadUsers}
              disabled={loading}
              aria-label="刷新用户列表"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>刷新</span>
            </button>
          </div>
        </div>

        {/* Plan filter pills row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--xq-border)]/70">
          <div role="group" aria-label="按会员等级筛选" className="flex flex-wrap items-center gap-1.5">
            {PLAN_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.val || 'all'}
                type="button"
                onClick={() => setPlanFilter(opt.val)}
                className={`min-h-[30px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  planFilter === opt.val
                    ? 'border border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                    : 'border border-transparent bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  setDebouncedQuery('');
                  setPlanFilter('');
                  setStatusFilter('');
                  setSortBy('created_desc');
                }}
                className="min-h-[30px] px-2 text-[12px] text-[var(--xq-text-muted)] hover:text-[var(--xq-accent)] transition-colors whitespace-nowrap"
              >
                重置筛选
              </button>
            )}
          </div>

          <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
            共匹配 {total} 位用户
            {totalPages > 1 ? ` · 第 ${page}/${totalPages} 页` : ''}
          </span>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-[var(--xq-crimson)]/40 bg-[var(--xq-bg-surface)] p-5 text-center">
          <p className="text-[13px] text-[var(--xq-crimson)]">{error}</p>
          <button
            type="button"
            onClick={loadUsers}
            className="mt-3 rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-[12px] font-semibold text-[var(--xq-accent-fg)]"
          >
            重试查询
          </button>
        </div>
      )}

      {/* Desktop / Tablet High-Density Table (>= md) */}
      {!error && (
        <section
          aria-label="注册用户表格"
          className="hidden md:block rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/50 text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                  <th className="py-2.5 px-4 text-left font-medium">用户昵称 / UUID</th>
                  <th className="py-2.5 px-3 text-left font-medium">绑定身份</th>
                  <th className="py-2.5 px-3 text-left font-medium">会员方案 / 到期</th>
                  <th className="py-2.5 px-3 text-right font-medium">云棋谱 / 积分</th>
                  <th className="py-2.5 px-3 text-right font-medium">在线设备</th>
                  <th className="py-2.5 px-3 text-left font-medium">状态</th>
                  <th className="py-2.5 px-3 text-left font-medium">注册时间</th>
                  <th className="py-2.5 px-4 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {loading && users.length === 0 ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={8} className="py-3.5 px-4">
                        <div className="h-5 w-full rounded bg-[var(--xq-bg-elevated)]" />
                      </td>
                    </tr>
                  ))
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[var(--xq-text-muted)]">
                      {hasFilters ? '没有符合当前筛选条件的用户' : '暂无注册用户数据'}
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isSelected = selectedUserId === u.userId;
                    const credits = u.creditsBalance ?? 0;
                    return (
                      <tr
                        key={u.userId}
                        onClick={() => setSelectedUserId(u.userId)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--xq-accent-soft)]'
                            : 'hover:bg-[var(--xq-bg-elevated)]/60'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-[var(--xq-text-primary)]">
                            {u.nickname}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                            <span>{truncateId(u.userId, 10, 6)}</span>
                            <button
                              type="button"
                              aria-label={`复制 ${u.nickname} 的 UUID`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopy(u.userId);
                              }}
                              className="rounded p-0.5 hover:text-[var(--xq-text-primary)]"
                            >
                              {copiedId === u.userId ? (
                                <Check className="h-3 w-3 text-[var(--xq-jade)]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[12px]">
                          {u.identities.length === 0 ? (
                            <span className="text-[var(--xq-text-muted)]">—</span>
                          ) : (
                            <div className="space-y-0.5">
                              {u.identities.map((id, idx) => (
                                <div key={idx} className="truncate max-w-[200px]">
                                  <span className="text-[var(--xq-text-muted)] mr-1">
                                    {formatProviderName(id.provider)}:
                                  </span>
                                  <span className="font-mono-num text-[var(--xq-text-secondary)]">
                                    {id.providerUid}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">{renderPlanSummary(u)}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          <div className="text-[var(--xq-text-primary)]">
                            {u.syncedGamesCount} 局 · {formatBytes(u.totalSyncBytes)}
                          </div>
                          <div className="text-[11px] text-[var(--xq-text-muted)]">
                            活跃 {u.mobilePointsBalance !== null && u.mobilePointsBalance !== undefined ? u.mobilePointsBalance : '—'} · AI {credits}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-[var(--xq-text-secondary)]">
                          {u.activeDevicesCount} 台
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-[12px] font-semibold ${
                              u.status === 'active'
                                ? 'text-[var(--xq-jade)]'
                                : 'text-[var(--xq-crimson)]'
                            }`}
                          >
                            {u.status === 'active' ? '正常' : '已封禁'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                          {formatDateShort(u.createdAt)}
                        </td>
                        <td
                          className="py-2.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openGrantModal(u)}
                              aria-label={`为 ${u.nickname} 赠送会员`}
                              className="rounded-md border border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-jade)] hover:brightness-110 whitespace-nowrap"
                            >
                              赠会员
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedUserId(u.userId)}
                              aria-label={`查看 ${u.nickname} 档案与风控`}
                              className="rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] whitespace-nowrap"
                            >
                              档案风控
                            </button>
                            <button
                              type="button"
                              onClick={() => onJumpToSync(u.userId)}
                              aria-label={`查看 ${u.nickname} 的云端同步数据`}
                              className="rounded-md border border-[var(--xq-border)] px-2.5 py-1.5 text-[12px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] whitespace-nowrap"
                            >
                              云数据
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

      {/* Mobile Structured Card List (< md) — Zero horizontal scroll */}
      {!error && (
        <section aria-label="注册用户卡片列表" className="md:hidden space-y-3">
          {loading && users.length === 0 ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-36 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 animate-pulse"
              />
            ))
          ) : users.length === 0 ? (
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-[13px] text-[var(--xq-text-muted)]">
              {hasFilters ? '没有符合当前筛选条件的用户' : '暂无注册用户数据'}
            </div>
          ) : (
            users.map((u) => (
              <article
                key={u.userId}
                className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15px] font-semibold text-[var(--xq-text-primary)] truncate">
                        {u.nickname}
                      </h3>
                      <span
                        className={`text-[12px] font-semibold shrink-0 ${
                          u.status === 'active'
                            ? 'text-[var(--xq-jade)]'
                            : 'text-[var(--xq-crimson)]'
                        }`}
                      >
                        {u.status === 'active' ? '正常' : '已封禁'}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono-num text-[11px] text-[var(--xq-text-muted)] truncate">
                      {truncateId(u.userId, 12, 6)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">{renderPlanSummary(u)}</div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--xq-text-secondary)] font-mono-num">
                  <div className="flex items-center gap-x-1.5 min-w-0 truncate">
                    <span>{u.syncedGamesCount} 局</span>
                    <span className="text-[var(--xq-text-muted)]">·</span>
                    <span>活跃分 {u.mobilePointsBalance !== null && u.mobilePointsBalance !== undefined ? u.mobilePointsBalance : '—'}</span>
                    <span className="text-[var(--xq-text-muted)]">·</span>
                    <span>AI分 {u.creditsBalance ?? 0}</span>
                    <span className="text-[var(--xq-text-muted)]">·</span>
                    <span>{u.activeDevicesCount} 台</span>
                  </div>
                  <span className="text-[11px] text-[var(--xq-text-muted)] shrink-0">
                    {formatDateShort(u.createdAt)}
                  </span>
                </div>

                {u.identities.length > 0 && (
                  <div className="text-[12px] text-[var(--xq-text-muted)] truncate">
                    {u.identities
                      .map((i) => `${formatProviderName(i.provider)} ${i.providerUid}`)
                      .join(' · ')}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openGrantModal(u)}
                    className="min-h-[44px] rounded-lg border border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] px-2 text-[12px] font-semibold text-[var(--xq-jade)]"
                  >
                    赠会员
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedUserId(u.userId)}
                    className="min-h-[44px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-2 text-[12px] font-medium text-[var(--xq-text-primary)]"
                  >
                    档案风控
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToSync(u.userId)}
                    className="min-h-[44px] rounded-lg border border-[var(--xq-border)] px-2 text-[12px] text-[var(--xq-text-secondary)]"
                  >
                    云数据
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      )}

      {/* Pagination Bar */}
      {!error && renderPagination()}

      {/* User Profile & Risk Control Drawer */}
      <ResponsiveDrawer
        open={Boolean(selectedUserId)}
        onClose={() => setSelectedUserId(null)}
        title={detail ? `用户档案与风控 · ${detail.user.nickname}` : '加载用户档案...'}
        subtitle={detail?.user.userId}
        widthClass="md:w-[580px]"
        footer={
          detail && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openGrantModal(detail.user)}
                  className="inline-flex min-h-[42px] md:min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 text-[12px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110"
                >
                  <Gift className="h-3.5 w-3.5" />
                  <span>赠送 / 延期会员</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const uid = detail.user.userId;
                    setSelectedUserId(null);
                    onJumpToSync(uid);
                  }}
                  className="inline-flex min-h-[42px] md:min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-3 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]"
                >
                  <Cloud className="h-3.5 w-3.5" />
                  <span>云同步数据</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => requestBanToggle(detail.user, detail.sessions.length)}
                className={`inline-flex min-h-[42px] md:min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-semibold ${
                  detail.user.status === 'banned'
                    ? 'border border-[var(--xq-jade)]/45 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                    : 'border border-[var(--xq-crimson)]/45 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                }`}
              >
                {detail.user.status === 'banned' ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>解封账号</span>
                  </>
                ) : (
                  <>
                    <ShieldBan className="h-3.5 w-3.5" />
                    <span>封禁账号</span>
                  </>
                )}
              </button>
            </div>
          )
        }
      >
        {detailLoading && !detail ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-24 rounded-lg bg-[var(--xq-bg-elevated)]" />
            <div className="h-32 rounded-lg bg-[var(--xq-bg-elevated)]" />
            <div className="h-32 rounded-lg bg-[var(--xq-bg-elevated)]" />
          </div>
        ) : detail ? (
          <>
            {/* Overview Summary */}
            <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3.5 space-y-2.5 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-semibold ${
                      detail.user.status === 'active'
                        ? 'text-[var(--xq-jade)]'
                        : 'text-[var(--xq-crimson)]'
                    }`}
                  >
                    {detail.user.status === 'active' ? '账号正常' : '已封禁'}
                  </span>
                  <span className="text-[var(--xq-text-muted)]">·</span>
                  <span className="font-mono-num text-[var(--xq-text-secondary)]">
                    同步游标 seq={detail.user.syncSeq}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setNicknameDraft(detail.user.nickname);
                      setEditingNickname((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-accent)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>改昵称</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(detail.user.userId)}
                    className="inline-flex items-center gap-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-accent)]"
                  >
                    {copiedId === detail.user.userId ? (
                      <Check className="h-3.5 w-3.5 text-[var(--xq-jade)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>复制 UUID</span>
                  </button>
                </div>
              </div>

              {editingNickname && (
                <form
                  onSubmit={handleSaveNickname}
                  className="flex items-center gap-2 pt-2 border-t border-[var(--xq-border)]"
                >
                  <input
                    type="text"
                    maxLength={32}
                    required
                    value={nicknameDraft}
                    onChange={(e) => setNicknameDraft(e.target.value)}
                    placeholder="输入新昵称（1~32字）"
                    className="flex-1 min-h-[34px] rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12px]"
                  />
                  <button
                    type="submit"
                    disabled={nicknameSaving}
                    className="min-h-[34px] rounded-md bg-[var(--xq-accent-bg)] px-3 text-[12px] font-medium text-[var(--xq-accent-fg)] disabled:opacity-50"
                  >
                    {nicknameSaving ? '保存中' : '保存'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingNickname(false)}
                    className="min-h-[34px] rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-muted)]"
                  >
                    取消
                  </button>
                </form>
              )}

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--xq-border)]">
                <div>
                  <div className="text-[11px] text-[var(--xq-text-muted)]">当前会员方案</div>
                  <div className="mt-0.5">{renderPlanSummary(detail.user)}</div>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-[var(--xq-text-muted)]">AI 积分余额</span>
                    <button
                      type="button"
                      onClick={() => setCreditsPanelOpen((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--xq-accent)] hover:underline"
                    >
                      <Coins className="h-3 w-3" />
                      <span>{creditsPanelOpen ? '收起' : '增减积分'}</span>
                    </button>
                  </div>
                  <div className="mt-0.5 font-mono-num text-[14px] font-semibold text-[var(--xq-text-primary)]">
                    {detail.user.creditsBalance ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--xq-text-muted)]">云端棋谱与存储</div>
                  <div className="mt-0.5 font-mono-num text-[var(--xq-text-primary)]">
                    {detail.user.syncedGamesCount} 局 · {formatBytes(detail.user.totalSyncBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--xq-text-muted)]">注册时间</div>
                  <div className="mt-0.5 font-mono-num text-[var(--xq-text-secondary)]">
                    {formatDateShort(detail.user.createdAt)}
                  </div>
                </div>
                <div className="col-span-2 pt-2 border-t border-[var(--xq-border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--xq-text-muted)]">
                        <span>移动端活跃积分</span>
                        <span className="rounded bg-[var(--xq-bg-elevated)] px-1.5 py-0.5 text-[10px]">
                          只读
                        </span>
                      </div>
                      {detail.mobilePoints ? (
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono-num">
                          <span className="text-[15px] font-semibold text-[var(--xq-accent)]">
                            {detail.mobilePoints.balance}
                          </span>
                          <span className="text-[11px] text-[var(--xq-text-secondary)]">
                            连签 {detail.mobilePoints.consecutiveDays} 天 · 累赚{' '}
                            {detail.mobilePoints.totalEarned} / 累耗 {detail.mobilePoints.totalSpent}
                          </span>
                          {detail.mobilePoints.lastCheckInDate && (
                            <span className="text-[11px] text-[var(--xq-text-muted)]">
                              · 上次签到 {detail.mobilePoints.lastCheckInDate}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
                          —（暂无移动端同步记录）
                        </div>
                      )}
                    </div>
                    {detail.mobilePoints && (
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                          同步于 {formatDateTime(detail.mobilePoints.syncedAt)}
                        </span>
                        {detail.mobilePoints.ledger.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setMobileLedgerExpanded((v) => !v)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--xq-accent)] hover:underline cursor-pointer"
                          >
                            <span>
                              {mobileLedgerExpanded
                                ? '收起流水'
                                : `展开最近流水（${detail.mobilePoints.ledger.length}）`}
                            </span>
                            {mobileLedgerExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {mobileLedgerExpanded &&
                    detail.mobilePoints &&
                    detail.mobilePoints.ledger.length > 0 && (
                      <div className="mt-2.5 max-h-64 overflow-y-auto rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] divide-y divide-[var(--xq-border)]">
                        {detail.mobilePoints.ledger.map((tx) => {
                          const isPositive = tx.amount >= 0;
                          return (
                            <div
                              key={tx.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium text-[var(--xq-text-primary)]">
                                  {tx.title || tx.action || '积分变动'}
                                </div>
                                <div className="mt-0.5 font-mono-num text-[var(--xq-text-muted)]">
                                  {tx.createdAt > 0 ? formatDateTime(tx.createdAt) : '—'}
                                  {tx.action ? ` · ${tx.action}` : ''}
                                </div>
                              </div>
                              <div className="text-right font-mono-num shrink-0">
                                <div
                                  className={`font-semibold ${
                                    isPositive
                                      ? 'text-[var(--xq-jade)]'
                                      : 'text-[var(--xq-crimson)]'
                                  }`}
                                >
                                  {isPositive ? `+${tx.amount}` : tx.amount}
                                </div>
                                <div className="text-[var(--xq-text-muted)]">
                                  余额 {tx.balanceAfter}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>
              </div>

              {/* Inline AI Credits Adjustment Panel */}
              {creditsPanelOpen && (
                <form
                  onSubmit={handleAdjustCredits}
                  className="pt-2.5 border-t border-[var(--xq-border)] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[var(--xq-text-muted)] mr-1">快捷额度：</span>
                    {[50, 100, 500, -50].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setCreditsDelta(v)}
                        className={`rounded-md border px-2 py-1 font-mono-num text-[11px] font-medium ${
                          creditsDelta === v
                            ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                            : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)]'
                        }`}
                      >
                        {v > 0 ? `+${v}` : v}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="number"
                      required
                      value={creditsDelta}
                      onChange={(e) => setCreditsDelta(Number(e.target.value))}
                      placeholder="变动值（正增负减）"
                      className="font-mono-num min-h-[36px] rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12px]"
                    />
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={creditsReason}
                      onChange={(e) => setCreditsReason(e.target.value)}
                      placeholder="必填：调整原因（写入流水与审计）"
                      className="sm:col-span-2 min-h-[36px] rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12px]"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCreditsPanelOpen(false)}
                      className="min-h-[32px] rounded-md border border-[var(--xq-border)] px-3 text-[12px] text-[var(--xq-text-muted)]"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={creditsSubmitting}
                      className="min-h-[32px] rounded-md bg-[var(--xq-accent-bg)] px-3 text-[12px] font-semibold text-[var(--xq-accent-fg)] disabled:opacity-50"
                    >
                      {creditsSubmitting ? '提交中...' : '确认调账'}
                    </button>
                  </div>
                </form>
              )}

              {detail.user.identities.length > 0 && (
                <div className="pt-2 border-t border-[var(--xq-border)] space-y-1">
                  <div className="text-[11px] text-[var(--xq-text-muted)]">已绑定身份凭据</div>
                  {detail.user.identities.map((id, i) => (
                    <div key={i} className="font-mono-num text-[12px] break-all">
                      <span className="text-[var(--xq-text-muted)] mr-1.5">
                        {formatProviderName(id.provider)}:
                      </span>
                      <span className="text-[var(--xq-text-primary)]">{id.providerUid}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Entitlements History */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-[var(--xq-text-primary)]">
                  会员权益记录（{detail.entitlements.length}）
                </h3>
              </div>

              {detail.entitlements.length === 0 ? (
                <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] py-5 text-center text-[12px] text-[var(--xq-text-muted)]">
                  暂无历史会员权益记录
                </div>
              ) : (
                <div className="divide-y divide-[var(--xq-border)] rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]">
                  {detail.entitlements.map((ent) => (
                    <div
                      key={ent.id}
                      className="flex items-center justify-between gap-3 p-3 text-[12px]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-1.5">
                          <span className="font-semibold text-[var(--xq-accent)]">
                            {ent.planCode === 'member_yearly'
                              ? '象棋X Pro 年卡/终身'
                              : ent.planCode === 'member'
                                ? '象棋X Pro 月/季卡'
                                : ent.planCode}
                          </span>
                          <span className="text-[var(--xq-text-muted)]">·</span>
                          <span
                            className={
                              ent.active ? 'text-[var(--xq-jade)] font-medium' : 'text-[var(--xq-text-muted)]'
                            }
                          >
                            {ent.active ? '生效中' : '已结束'}
                          </span>
                        </div>
                        <div className="text-[var(--xq-text-secondary)] truncate">
                          {formatEntitlementSource(ent.source)}
                          {ent.sourceRef ? ` · ${ent.sourceRef}` : ''}
                        </div>
                        <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                          {formatDateShort(ent.startsAt)} ~{' '}
                          {ent.endsAt === null ? (
                            <span className="text-[var(--xq-jade)] font-medium">永久有效</span>
                          ) : (
                            formatDateShort(ent.endsAt)
                          )}{' '}
                          · {truncateId(ent.id, 8, 4)}
                        </div>
                      </div>
                      {ent.active && (
                        <button
                          type="button"
                          onClick={() =>
                            requestRevokeEntitlement(
                              detail.user.userId,
                              ent.id,
                              ent.sourceRef || formatEntitlementSource(ent.source),
                            )
                          }
                          className="min-h-[38px] sm:min-h-[30px] shrink-0 rounded-md border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-2.5 text-[12px] font-medium text-[var(--xq-crimson)] hover:brightness-110 whitespace-nowrap"
                        >
                          立即终止
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Active Sessions */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--xq-text-primary)]">
                  <Smartphone className="h-3.5 w-3.5 text-[var(--xq-text-muted)]" />
                  <span>当前在线设备会话（{detail.sessions.length}）</span>
                </h3>
                {detail.sessions.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => requestKickAllSessions(detail.user.userId, detail.sessions)}
                    className="text-[12px] font-medium text-[var(--xq-crimson)] hover:underline whitespace-nowrap"
                  >
                    全部踢下线
                  </button>
                )}
              </div>

              {detail.sessions.length === 0 ? (
                <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] py-5 text-center text-[12px] text-[var(--xq-text-muted)]">
                  当前无活跃登录设备会话
                </div>
              ) : (
                <div className="divide-y divide-[var(--xq-border)] rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]">
                  {detail.sessions.map((s) => (
                    <div
                      key={s.sessionId}
                      className="flex items-center justify-between gap-3 p-3 text-[12px]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--xq-text-primary)] truncate">
                          {s.deviceName}
                        </div>
                        <div className="mt-0.5 font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                          {formatPlatformLabel(s.platform)} v{s.appVersion} · 活跃于{' '}
                          {formatDateTime(s.lastSeenAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          requestKickSession(detail.user.userId, s.sessionId, s.deviceName)
                        }
                        className="min-h-[38px] sm:min-h-[30px] shrink-0 rounded-md border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-2.5 text-[12px] font-medium text-[var(--xq-crimson)] hover:brightness-110"
                      >
                        踢下线
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </ResponsiveDrawer>

      {/* Grant / Extend Membership Modal */}
      {grantTarget && grantPreview && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !grantSubmitting) setGrantTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="grant-modal-title"
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 shadow-2xl pb-safe max-h-[92vh] overflow-y-auto"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--xq-border-strong)] sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-[var(--xq-border)]">
              <h3 id="grant-modal-title" className="text-[15px] font-semibold">
                赠送 / 延期会员 · {grantTarget.nickname}
              </h3>
              <button
                type="button"
                onClick={() => setGrantTarget(null)}
                aria-label="关闭赠会员窗口"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleGrantSubmit} className="mt-4 space-y-4">
              {/* Plan Tier Selector */}
              <div>
                <div className="text-[12px] text-[var(--xq-text-muted)] mb-2">会员权益档位</div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      code: 'member' as const,
                      title: 'Pro 月/季卡',
                      desc: '云同步 · 复盘 · AI 教练',
                    },
                    {
                      code: 'member_yearly' as const,
                      title: 'Pro 年卡 / 终身',
                      desc: '含连线自动走棋',
                    },
                  ].map((tier) => (
                    <button
                      key={tier.code}
                      type="button"
                      onClick={() => setGrantPlanCode(tier.code)}
                      className={`rounded-lg border p-2.5 text-left transition-colors ${
                        grantPlanCode === tier.code
                          ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                          : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] hover:border-[var(--xq-border-strong)]'
                      }`}
                    >
                      <div
                        className={`text-[12px] font-semibold ${
                          grantPlanCode === tier.code
                            ? 'text-[var(--xq-accent)]'
                            : 'text-[var(--xq-text-primary)]'
                        }`}
                      >
                        {tier.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--xq-text-muted)]">
                        {tier.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Presets */}
              <div>
                <div className="text-[12px] text-[var(--xq-text-muted)] mb-2">快捷档位</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { d: 30, plan: 'member' as const, lifetime: false, label: '30 天 · 月卡' },
                    { d: 90, plan: 'member' as const, lifetime: false, label: '90 天 · 季卡' },
                    {
                      d: 365,
                      plan: 'member_yearly' as const,
                      lifetime: false,
                      label: '365 天 · 年卡',
                    },
                    {
                      d: 0,
                      plan: 'member_yearly' as const,
                      lifetime: true,
                      label: '永久 · 终身',
                    },
                  ].map((p) => {
                    const active =
                      grantPlanCode === p.plan &&
                      grantLifetime === p.lifetime &&
                      (p.lifetime || grantDays === p.d);
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setGrantPlanCode(p.plan);
                          setGrantLifetime(p.lifetime);
                          if (!p.lifetime) setGrantDays(p.d);
                        }}
                        className={`min-h-[40px] sm:min-h-[34px] rounded-lg border px-2 text-[12px] font-medium transition-colors ${
                          active
                            ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                            : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lifetime Toggle + Custom Days */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="grant-days-input"
                    className="text-[12px] font-medium text-[var(--xq-text-secondary)]"
                  >
                    自定义增加天数（1 ~ 36500）
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--xq-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={grantLifetime}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setGrantLifetime(checked);
                        if (checked) setGrantPlanCode('member_yearly');
                      }}
                      className="rounded border-[var(--xq-border-strong)] accent-[var(--xq-accent)]"
                    />
                    <span>永久有效（终身）</span>
                  </label>
                </div>
                {!grantLifetime && (
                  <input
                    id="grant-days-input"
                    type="number"
                    min={1}
                    max={36500}
                    required
                    value={grantDays}
                    onChange={(e) => setGrantDays(Number(e.target.value))}
                    className="font-mono-num w-full min-h-[42px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px]"
                  />
                )}
              </div>

              {/* Live Expiry Stacking Calculation Preview */}
              <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[12px] space-y-1">
                <div className="text-[11px] text-[var(--xq-text-muted)]">到期时间实时演算预览</div>
                <div className="font-mono-num text-[var(--xq-text-secondary)]">
                  当前状态：
                  {grantTarget.planCode === 'free'
                    ? '免费版 / 已到期'
                    : grantTarget.planExpiresAt === null
                      ? `${grantTarget.planCode === 'member_yearly' ? 'Pro 年卡/终身' : 'Pro 月/季卡'}（永久有效）`
                      : `${grantTarget.planCode === 'member_yearly' ? 'Pro 年卡/终身' : 'Pro 月/季卡'} 至 ${formatDateShort(grantTarget.planExpiresAt)}`}
                </div>
                {grantPreview.mode === 'already_lifetime' ? (
                  <div className="font-medium text-[var(--xq-amber)]">
                    该用户已拥有永久会员权益，无需重复延期。
                  </div>
                ) : grantPreview.mode === 'grant_lifetime' ? (
                  <div className="font-mono-num font-semibold text-[var(--xq-jade)]">
                    操作后立即生效：{grantPlanCode === 'member_yearly' ? 'Pro 年卡/终身' : 'Pro 月/季卡'}（永久有效）
                  </div>
                ) : grantPreview.mode === 'upgrade_carryover' ? (
                  <div className="font-mono-num font-semibold text-[var(--xq-jade)]">
                    升级至 Pro 年卡并生效至 {formatDateShort(grantPreview.endsAt)}（+{grantPreview.addedDays} 天
                    {grantPreview.carryoverDays > 0
                      ? `，含原月/季卡 50% 折算 +${grantPreview.carryoverDays} 天`
                      : ''}
                    ）
                  </div>
                ) : (
                  <div className="font-mono-num font-semibold text-[var(--xq-jade)]">
                    操作后{grantPreview.mode === 'stack' ? '自动顺延至' : '生效至'}：
                    {formatDateShort(grantPreview.endsAt)}（+{grantPreview.addedDays} 天）
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="grant-note-input"
                  className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                >
                  备注说明（可选，将记录于权益来源与审计日志）
                </label>
                <input
                  id="grant-note-input"
                  type="text"
                  value={grantNote}
                  onChange={(e) => setGrantNote(e.target.value)}
                  placeholder="如：内测棋友赠送 / 微信转账开通"
                  className="w-full min-h-[42px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGrantTarget(null)}
                  disabled={grantSubmitting}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-4 text-[13px] font-medium"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={grantSubmitting || grantPreview.mode === 'already_lifetime'}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
                >
                  {grantSubmitting ? '提交中...' : grantLifetime ? '确认开通永久会员' : '确认开通 / 延期'}
                </button>
              </div>
            </form>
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
}
