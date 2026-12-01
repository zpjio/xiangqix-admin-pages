import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Cloud, Copy, Gift, Search, ShieldBan, ShieldCheck, Smartphone, X } from 'lucide-react';
import { calculateEntitlementExtension } from '../lib/adminLogic';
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
import type { AdminUserSummary, ToastItem, UserDetailResponse } from '../types/admin';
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
  const [query, setQuery] = useState('');
  const [planFilter, setPlanFilter] = useState<string>(initialPlanFilter || '');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter || '');
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // User Detail Drawer
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Grant Modal
  const [grantTarget, setGrantTarget] = useState<AdminUserSummary | null>(null);
  const [grantDays, setGrantDays] = useState<number>(365);
  const [grantNote, setGrantNote] = useState('');
  const [grantSubmitting, setGrantSubmitting] = useState(false);

  // Confirm Dialog
  const [confirmState, setConfirmState] = useState<Omit<ConfirmDialogProps, 'onCancel'> | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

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
        q: query.trim() || undefined,
        plan: planFilter || undefined,
        status: statusFilter || undefined,
      });
      setUsers(res.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载用户列表失败');
    } finally {
      setLoading(false);
    }
  }, [api, query, planFilter, statusFilter]);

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
      loadUserDetail(selectedUserId);
    } else {
      setDetail(null);
    }
  }, [selectedUserId, loadUserDetail]);

  useEffect(() => {
    if (externalOpenUserId) {
      setSelectedUserId(externalOpenUserId);
      onClearExternalUser?.();
    }
  }, [externalOpenUserId, onClearExternalUser]);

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
    if (!Number.isFinite(grantDays) || grantDays < 1 || grantDays > 36500) {
      onNotify('请输入 1 至 36500 之间的有效会员天数', 'error');
      return;
    }
    setGrantSubmitting(true);
    try {
      await api.grantEntitlement(grantTarget.userId, {
        planCode: 'member',
        durationDays: Math.floor(grantDays),
        note: grantNote.trim() || undefined,
      });
      onNotify(`已为用户「${grantTarget.nickname}」顺延 ${Math.floor(grantDays)} 天会员权益`, 'success');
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
          <div className="font-mono-num text-[11px] mt-0.5 text-emerald-400 font-medium">永久有效</div>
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
    ? calculateEntitlementExtension(grantTarget.planExpiresAt, Number.isFinite(grantDays) ? grantDays : 1)
    : null;

  const hasFilters = Boolean(query.trim() || planFilter || statusFilter);

  return (
    <div className="space-y-4">
      {/* Search & Segmented Filter Toolbar */}
      <section
        aria-label="用户筛选工具栏"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--xq-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="搜索用户昵称、邮箱、OpenID 或 UUID"
              placeholder="搜索昵称 / 邮箱 / 微信 OpenID / UUID"
              className="w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-8 py-2 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="清空搜索关键词"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
            {/* Plan segmented filter */}
            <div
              role="group"
              aria-label="按会员等级筛选"
              className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
            >
              {[
                { val: '', label: '全部等级' },
                { val: 'member', label: '会员' },
                { val: 'free', label: '免费' },
              ].map((opt) => (
                <button
                  key={opt.val || 'all'}
                  type="button"
                  onClick={() => setPlanFilter(opt.val)}
                  className={`min-h-[36px] sm:min-h-[34px] rounded-md px-3 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    planFilter === opt.val
                      ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                      : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Status segmented filter */}
            <div
              role="group"
              aria-label="按账号状态筛选"
              className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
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
                  className={`min-h-[36px] sm:min-h-[34px] rounded-md px-3 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === opt.val
                      ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                      : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPlanFilter('');
                  setStatusFilter('');
                }}
                className="min-h-[34px] px-2.5 text-[12px] text-[var(--xq-text-muted)] hover:text-[var(--xq-accent)] transition-colors whitespace-nowrap"
              >
                重置筛选
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-[12px] text-[var(--xq-text-muted)]">
          <span className="font-mono-num">共匹配 {users.length} 位注册用户</span>
          <span className="hidden md:inline">点击任意用户行可在右侧展开连续风控抽屉</span>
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
                  <th className="py-2.5 px-3 text-right font-medium">云棋谱 / 存储</th>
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
                          <div className="text-[var(--xq-text-primary)]">{u.syncedGamesCount} 局</div>
                          <div className="text-[11px] text-[var(--xq-text-muted)]">
                            {formatBytes(u.totalSyncBytes)}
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
                              onClick={() => {
                                setGrantTarget(u);
                                setGrantDays(365);
                                setGrantNote('');
                              }}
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

                {/* Unboxed metadata row without trailing wrap dot */}
                <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--xq-text-secondary)] font-mono-num">
                  <div className="flex items-center gap-x-1.5 min-w-0 truncate">
                    <span>{u.syncedGamesCount} 局棋谱</span>
                    <span className="text-[var(--xq-text-muted)]">·</span>
                    <span>{formatBytes(u.totalSyncBytes)}</span>
                    <span className="text-[var(--xq-text-muted)]">·</span>
                    <span>在线 {u.activeDevicesCount} 台</span>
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
                    onClick={() => {
                      setGrantTarget(u);
                      setGrantDays(365);
                      setGrantNote('');
                    }}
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

      {/* User Profile & Risk Control Drawer (Right slide-over on Desktop/Tablet, Bottom Sheet on Mobile) */}
      <ResponsiveDrawer
        open={Boolean(selectedUserId)}
        onClose={() => setSelectedUserId(null)}
        title={detail ? `用户档案与风控 · ${detail.user.nickname}` : '加载用户档案...'}
        subtitle={detail?.user.userId}
        widthClass="md:w-[560px]"
        footer={
          detail && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setGrantTarget(detail.user);
                    setGrantDays(365);
                    setGrantNote('');
                  }}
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
                  <span>复制完整 UUID</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--xq-border)]">
                <div>
                  <div className="text-[11px] text-[var(--xq-text-muted)]">当前会员方案</div>
                  <div className="mt-0.5">{renderPlanSummary(detail.user)}</div>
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
              </div>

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
                                ? '象棋X Pro'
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
                          {ent.source}
                          {ent.sourceRef ? ` (${ent.sourceRef})` : ''}
                        </div>
                        <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                          {formatDateShort(ent.startsAt)} ~ {formatDateShort(ent.endsAt)} · {ent.id}
                        </div>
                      </div>
                      {ent.active && (
                        <button
                          type="button"
                          onClick={() =>
                            requestRevokeEntitlement(
                              detail.user.userId,
                              ent.id,
                              ent.sourceRef || ent.source,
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
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 shadow-2xl pb-safe"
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
              <div>
                <div className="text-[12px] text-[var(--xq-text-muted)] mb-2">快捷档位</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { d: 30, label: '30 天 · 月卡' },
                    { d: 90, label: '90 天 · 季卡' },
                    { d: 365, label: '365 天 · 年卡' },
                    { d: 3650, label: '10 年 · 挚友' },
                  ].map((p) => (
                    <button
                      key={p.d}
                      type="button"
                      onClick={() => setGrantDays(p.d)}
                      className={`min-h-[40px] sm:min-h-[34px] rounded-lg border px-2 text-[12px] font-medium transition-colors ${
                        grantDays === p.d
                          ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                          : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="grant-days-input"
                  className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                >
                  自定义增加会员天数（1 ~ 36500）
                </label>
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
              </div>

              {/* Live Expiry Stacking Calculation Preview */}
              <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[12px] space-y-1">
                <div className="text-[11px] text-[var(--xq-text-muted)]">到期时间实时演算预览</div>
                <div className="font-mono-num text-[var(--xq-text-secondary)]">
                  当前状态：
                  {grantPreview.isStacked
                    ? `会员至 ${formatDateShort(grantTarget.planExpiresAt)}`
                    : '免费版 / 已到期'}
                </div>
                <div className="font-mono-num font-semibold text-[var(--xq-jade)]">
                  操作后{grantPreview.isStacked ? '自动顺延至' : '生效至'}：
                  {formatDateShort(grantPreview.endsAt)}（+{grantPreview.addedDays} 天）
                </div>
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
                  disabled={grantSubmitting}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
                >
                  {grantSubmitting ? '提交中...' : '确认开通 / 延期'}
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
