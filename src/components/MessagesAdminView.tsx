import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CopyPlus,
  Mail,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { truncateId } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type {
  AdminDirectMessageRecord,
  AdminMessageCampaign,
  AdminUserSummary,
  ToastItem,
} from '../types/admin';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';

interface MessagesAdminViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onInspectUser?: (userId: string) => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
}

const AUDIENCE_LABEL: Record<string, string> = {
  all: '全体用户',
  free: '仅免费用户',
  member: '全部 Pro 会员',
  member_only: '仅月/季卡会员',
  member_yearly: '仅年卡 / 终身版',
  expiring_soon: '7天内即将到期会员',
};

const CATEGORY_META: Record<string, { label: string; cls: string }> = {
  system: {
    label: '系统公告',
    cls: 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]',
  },
  membership: {
    label: '会员通知',
    cls: 'border-[var(--xq-accent)]/35 bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]',
  },
  promo: {
    label: '优惠促销',
    cls: 'border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]',
  },
  content: {
    label: '谱库上新',
    cls: 'border-[var(--xq-celadon)]/35 bg-[var(--xq-celadon-soft)] text-[var(--xq-celadon)]',
  },
};

const PLATFORM_LABEL: Record<string, string> = {
  desktop: '桌面端',
  h5: '移动 H5',
  weapp: '小程序',
};

const INPUT_CLS =
  'w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none transition-colors';

function formatTime(ms?: number | null): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return String(ms);
  }
}

type CampaignDerivedStatus = 'active' | 'expired' | 'inactive';

function getCampaignStatus(c: AdminMessageCampaign, now: number = Date.now()): CampaignDerivedStatus {
  if (!c.active) return 'inactive';
  if (typeof c.expiresAt === 'number' && c.expiresAt <= now) return 'expired';
  return 'active';
}

export function MessagesAdminView({
  api,
  refreshSignal,
  onInspectUser,
  onNotify,
}: MessagesAdminViewProps) {
  const [campaigns, setCampaigns] = useState<AdminMessageCampaign[]>([]);
  const [directMessages, setDirectMessages] = useState<AdminDirectMessageRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyCampaignId, setBusyCampaignId] = useState<string | null>(null);

  // History view & filters
  const [historyTab, setHistoryTab] = useState<'campaigns' | 'direct'>('campaigns');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | CampaignDerivedStatus>('all');
  const [filterQuery, setFilterQuery] = useState('');

  // ConfirmDialog state
  const [confirmState, setConfirmState] = useState<Omit<ConfirmDialogProps, 'onCancel'> | null>(
    null,
  );
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Composer state
  const formRef = useRef<HTMLFormElement | null>(null);
  const [sendMode, setSendMode] = useState<'broadcast' | 'direct'>('broadcast');
  const [targetUserId, setTargetUserId] = useState('');
  const [selectedUserLabel, setSelectedUserLabel] = useState<string | null>(null);
  const [userSearchInput, setUserSearchInput] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<AdminUserSummary[]>([]);
  const [userSearching, setUserSearching] = useState(false);

  const [category, setCategory] = useState<'system' | 'membership' | 'promo' | 'content'>('promo');
  const [audience, setAudience] = useState<
    'all' | 'free' | 'member' | 'member_only' | 'member_yearly' | 'expiring_soon'
  >('member');
  const [platforms, setPlatforms] = useState<string[]>(['desktop', 'h5']);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [actionType, setActionType] = useState<'none' | 'open_upgrade' | 'open_url' | 'open_sync'>(
    'open_upgrade',
  );
  const [actionLabel, setActionLabel] = useState('查看优惠详情');
  const [actionTarget, setActionTarget] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('30');

  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMessageCampaigns();
      setCampaigns(res.campaigns || []);
      setDirectMessages(res.directMessages || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载消息列表失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [api, onNotify]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages, refreshSignal]);

  // Debounced user search for direct message picker
  useEffect(() => {
    if (sendMode !== 'direct') return;
    const q = userSearchInput.trim();
    if (!q) {
      setUserSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setUserSearching(true);
      try {
        const res = await api.getUsers({ q, limit: 6, offset: 0 });
        if (!cancelled) setUserSearchResults(res.users || []);
      } catch {
        if (!cancelled) setUserSearchResults([]);
      } finally {
        if (!cancelled) setUserSearching(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [api, sendMode, userSearchInput]);

  const handleCategoryChange = (next: 'system' | 'membership' | 'promo' | 'content') => {
    setCategory(next);
    // Compliance default: promo messages default to desktop + h5 only (excluding weapp).
    if (next === 'promo') {
      setPlatforms(['desktop', 'h5']);
      if (actionType === 'none') {
        setActionType('open_upgrade');
        setActionLabel('立即续费');
      }
    } else if (next === 'system' || next === 'content') {
      setPlatforms(['desktop', 'h5', 'weapp']);
    }
  };

  const togglePlatform = (p: string) => {
    setPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p],
    );
  };

  const weappComplianceRisk =
    platforms.includes('weapp') && (category === 'promo' || actionType === 'open_upgrade');

  const executeSend = async () => {
    setSending(true);
    setConfirmLoading(true);
    try {
      if (sendMode === 'direct') {
        await api.sendDirectMessage({
          userId: targetUserId.trim(),
          category,
          title: title.trim(),
          body: body.trim(),
          platforms,
          actionType,
          actionLabel: actionLabel.trim() || undefined,
          actionTarget: actionTarget.trim() || undefined,
        });
        onNotify('已发送单人定向私信', 'success');
        void loadMessages();
      } else {
        const expDays = Number(expiresInDays.trim());
        const res = await api.broadcastMessage({
          category,
          title: title.trim(),
          body: body.trim(),
          audience,
          platforms,
          actionType,
          actionLabel: actionLabel.trim() || undefined,
          actionTarget: actionTarget.trim() || undefined,
          expiresInDays: Number.isInteger(expDays) && expDays > 0 ? expDays : undefined,
        });
        setCampaigns((prev) => [res.campaign, ...prev]);
        onNotify('已发布分群站内信推送', 'success');
      }
      setTitle('');
      setBody('');
      setConfirmState(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '推送失败', 'error');
    } finally {
      setSending(false);
      setConfirmLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (platforms.length === 0) {
      onNotify('请至少选择一个推送平台', 'error');
      return;
    }
    if (sendMode === 'direct' && !targetUserId.trim()) {
      onNotify('请输入或搜索选择目标用户 UUID', 'error');
      return;
    }
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (!trimmedTitle || trimmedTitle.length > 80) {
      onNotify('消息标题长度需在 1 ~ 80 字之间', 'error');
      return;
    }
    if (!trimmedBody || trimmedBody.length > 1000) {
      onNotify('消息正文长度需在 1 ~ 1000 字之间', 'error');
      return;
    }

    const platformText = platforms.map((p) => PLATFORM_LABEL[p] || p).join(' / ');
    const impacts: string[] = [
      `分类：${CATEGORY_META[category]?.label || category}`,
      sendMode === 'direct'
        ? `接收用户：${selectedUserLabel ? `${selectedUserLabel} (${truncateId(targetUserId.trim(), 8, 4)})` : targetUserId.trim()}`
        : `目标受众：${AUDIENCE_LABEL[audience] || audience}`,
      `展示端：${platformText}`,
      `标题：${trimmedTitle}`,
    ];
    if (weappComplianceRisk) {
      impacts.push('合规提醒：当前包含「微信小程序」端且涉及促销或会员升级入口，请确认符合小程序审核规范。');
    }

    setConfirmState({
      open: true,
      title: sendMode === 'direct' ? '确认发送单人定向私信' : '确认发布分群站内信推送',
      description:
        sendMode === 'direct'
          ? '消息将立即投递到该用户的站内信收件箱。'
          : audience === 'all'
            ? '即将向全体注册用户发布站内信公告，请仔细核对文案与展示平台。'
            : '公告发布后将立即对符合受众条件的在线用户生效。',
      impacts,
      danger: sendMode === 'broadcast' && (audience === 'all' || weappComplianceRisk),
      confirmLabel: sendMode === 'direct' ? '确认发送私信' : '确认发布推送',
      onConfirm: executeSend,
    });
  };

  const requestToggleActive = (c: AdminMessageCampaign) => {
    const nextActive = !c.active;
    setConfirmState({
      open: true,
      title: nextActive ? '恢复展示该公告？' : '撤回该分群公告？',
      description: nextActive
        ? `恢复后，「${c.title}」将重新向未过期的目标受众展示。`
        : `撤回后，「${c.title}」将不再向用户端展示（已读统计会保留）。`,
      impacts: [
        `受众：${AUDIENCE_LABEL[c.audience] || c.audience}`,
        `当前已读：${c.readCount.toLocaleString()} 人`,
      ],
      danger: !nextActive,
      confirmLabel: nextActive ? '确认恢复展示' : '确认撤回',
      onConfirm: async () => {
        setConfirmLoading(true);
        setBusyCampaignId(c.id);
        try {
          await api.toggleMessageCampaign(c.id, nextActive);
          setCampaigns((prev) =>
            prev.map((item) => (item.id === c.id ? { ...item, active: nextActive } : item)),
          );
          onNotify(nextActive ? '已恢复该消息展示' : '已撤回该消息', 'success');
          setConfirmState(null);
        } catch (err) {
          onNotify(err instanceof Error ? err.message : '操作失败', 'error');
        } finally {
          setConfirmLoading(false);
          setBusyCampaignId(null);
        }
      },
    });
  };

  const requestDeleteCampaign = (c: AdminMessageCampaign) => {
    setConfirmState({
      open: true,
      title: '永久删除历史公告？',
      description: `即将从数据库彻底删除「${c.title}」及其已读记录，删除后不可恢复。`,
      impacts: [
        `分类：${CATEGORY_META[c.category]?.label || c.category}`,
        `受众：${AUDIENCE_LABEL[c.audience] || c.audience}`,
        `已读人数：${c.readCount.toLocaleString()} 人`,
      ],
      danger: true,
      confirmLabel: '确认永久删除',
      onConfirm: async () => {
        setConfirmLoading(true);
        setBusyCampaignId(c.id);
        try {
          await api.deleteMessageCampaign(c.id);
          setCampaigns((prev) => prev.filter((item) => item.id !== c.id));
          onNotify('已删除该历史公告', 'success');
          setConfirmState(null);
        } catch (err) {
          onNotify(err instanceof Error ? err.message : '删除失败', 'error');
        } finally {
          setConfirmLoading(false);
          setBusyCampaignId(null);
        }
      },
    });
  };

  const handleDuplicateToComposer = (c: AdminMessageCampaign) => {
    setSendMode('broadcast');
    if (c.category === 'system' || c.category === 'membership' || c.category === 'promo' || c.category === 'content') {
      setCategory(c.category);
    }
    if (
      c.audience === 'all' ||
      c.audience === 'free' ||
      c.audience === 'member' ||
      c.audience === 'member_only' ||
      c.audience === 'member_yearly' ||
      c.audience === 'expiring_soon'
    ) {
      setAudience(c.audience);
    }
    setPlatforms(c.platforms.length > 0 ? [...c.platforms] : ['desktop', 'h5']);
    setTitle(c.title);
    setBody(c.body);
    if (
      c.actionType === 'none' ||
      c.actionType === 'open_upgrade' ||
      c.actionType === 'open_url' ||
      c.actionType === 'open_sync'
    ) {
      setActionType(c.actionType);
    }
    setActionLabel(c.actionLabel || '');
    setActionTarget(c.actionTarget || '');
    onNotify('已将历史公告内容回填至编辑器，可修改后重新发布', 'info');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const nowMs = Date.now();
  const statusCounts = useMemo(() => {
    let active = 0;
    let expired = 0;
    let inactive = 0;
    for (const c of campaigns) {
      const st = getCampaignStatus(c, nowMs);
      if (st === 'active') active += 1;
      else if (st === 'expired') expired += 1;
      else inactive += 1;
    }
    return { active, expired, inactive };
  }, [campaigns, nowMs]);

  const filteredCampaigns = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (filterCategory !== 'all' && c.category !== filterCategory) return false;
      if (filterStatus !== 'all' && getCampaignStatus(c, nowMs) !== filterStatus) return false;
      if (q && !c.title.toLowerCase().includes(q) && !c.body.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [campaigns, filterCategory, filterStatus, filterQuery, nowMs]);

  const filteredDirectMessages = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return directMessages.filter((m) => {
      if (filterCategory !== 'all' && m.category !== filterCategory) return false;
      if (
        q &&
        !m.title.toLowerCase().includes(q) &&
        !m.body.toLowerCase().includes(q) &&
        !m.userNickname.toLowerCase().includes(q) &&
        !m.userId.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [directMessages, filterCategory, filterQuery]);

  const renderStatusBadge = (c: AdminMessageCampaign) => {
    const st = getCampaignStatus(c, nowMs);
    if (st === 'active') {
      return (
        <span className="inline-flex items-center rounded-full border border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--xq-jade)]">
          展示中
        </span>
      );
    }
    if (st === 'expired') {
      return (
        <span className="inline-flex items-center rounded-full border border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--xq-amber)]">
          已过期
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--xq-text-muted)]">
        已撤回
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--xq-text-primary)] flex items-center gap-2">
            <BellRing className="h-5 w-5 text-[var(--xq-accent)]" />
            <span>站内信消息推送</span>
          </h2>
          <p className="text-xs text-[var(--xq-text-muted)] mt-0.5">
            支持给会员/免费用户/即将到期会员精准推送通知与优惠活动；会员开通与 7天/3天到期提醒已由服务端自动触发。
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMessages()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? '同步中…' : '刷新列表'}</span>
        </button>
      </div>

      {/* 新建推送表单 */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--xq-border)] pb-3">
          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-1">
            <button
              type="button"
              onClick={() => setSendMode('broadcast')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                sendMode === 'broadcast'
                  ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] font-semibold'
                  : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>分群推送（推荐）</span>
            </button>
            <button
              type="button"
              onClick={() => setSendMode('direct')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                sendMode === 'direct'
                  ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] font-semibold'
                  : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>单人私信</span>
            </button>
          </div>
          <span className="text-[11px] text-[var(--xq-text-muted)]">
            促销类消息默认仅展示在桌面端与移动 H5
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <label className="space-y-1.5">
            <span className="text-[var(--xq-text-secondary)]">消息分类</span>
            <select
              value={category}
              onChange={(e) =>
                handleCategoryChange(e.target.value as 'system' | 'membership' | 'promo' | 'content')
              }
              className={INPUT_CLS}
            >
              <option value="promo">优惠促销（默认仅桌面+H5）</option>
              <option value="membership">会员通知</option>
              <option value="content">谱库 / 功能上新</option>
              <option value="system">系统公告</option>
            </select>
          </label>

          {sendMode === 'broadcast' ? (
            <label className="space-y-1.5">
              <span className="text-[var(--xq-text-secondary)]">目标受众</span>
              <select
                value={audience}
                onChange={(e) =>
                  setAudience(
                    e.target.value as
                      | 'all'
                      | 'free'
                      | 'member'
                      | 'member_only'
                      | 'member_yearly'
                      | 'expiring_soon',
                  )
                }
                className={INPUT_CLS}
              >
                <option value="member">全部 Pro 会员</option>
                <option value="expiring_soon">7 天内即将到期会员</option>
                <option value="member_only">仅月/季卡会员（引导升级年卡）</option>
                <option value="member_yearly">仅年卡 / 终身版会员</option>
                <option value="free">仅免费账号用户</option>
                <option value="all">全体注册用户</option>
              </select>
            </label>
          ) : (
            <div className="space-y-1.5">
              <span className="text-[var(--xq-text-secondary)]">目标用户（搜索或贴入 UUID）</span>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={targetUserId}
                  onChange={(e) => {
                    setTargetUserId(e.target.value);
                    setSelectedUserLabel(null);
                  }}
                  placeholder="输入用户 UUID，或在下方按昵称搜索"
                  className={`${INPUT_CLS} font-mono-num`}
                />
                {selectedUserLabel && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded bg-[var(--xq-celadon-soft)] px-2 py-0.5 text-[11px] text-[var(--xq-celadon)]">
                    已选用户：{selectedUserLabel}
                  </span>
                )}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--xq-text-muted)]" />
                <input
                  type="search"
                  value={userSearchInput}
                  onChange={(e) => setUserSearchInput(e.target.value)}
                  placeholder="快捷搜昵称 / 邮箱选人…"
                  className={`${INPUT_CLS} pl-8 py-1.5 text-[11px]`}
                />
                {userSearchInput.trim() && (
                  <div className="absolute left-0 right-0 z-20 mt-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] shadow-xl max-h-48 overflow-y-auto">
                    {userSearching ? (
                      <div className="px-3 py-2 text-[11px] text-[var(--xq-text-muted)]">搜索中…</div>
                    ) : userSearchResults.length === 0 ? (
                      <div className="px-3 py-2 text-[11px] text-[var(--xq-text-muted)]">未找到匹配用户</div>
                    ) : (
                      userSearchResults.map((u) => (
                        <button
                          key={u.userId}
                          type="button"
                          onClick={() => {
                            setTargetUserId(u.userId);
                            setSelectedUserLabel(u.nickname || truncateId(u.userId, 8, 4));
                            setUserSearchInput('');
                            setUserSearchResults([]);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-[var(--xq-bg-elevated)] flex items-center justify-between gap-2 border-b border-[var(--xq-border)] last:border-b-0 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--xq-text-primary)] truncate">
                              {u.nickname || '未命名用户'}
                            </div>
                            <div className="font-mono-num text-[10px] text-[var(--xq-text-muted)] truncate">
                              {u.userId}
                            </div>
                          </div>
                          <span className="shrink-0 rounded bg-[var(--xq-bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--xq-text-secondary)]">
                            {u.planCode}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <span className="text-[var(--xq-text-secondary)]">可见端（合规控制）</span>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {[
                { id: 'desktop', label: '桌面端' },
                { id: 'h5', label: '移动 H5' },
                { id: 'weapp', label: '微信小程序' },
              ].map((p) => {
                const checked = platforms.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors cursor-pointer ${
                      checked
                        ? 'border-[var(--xq-accent)]/45 bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-medium'
                        : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="accent-[var(--xq-accent-bg)]"
                      checked={checked}
                      onChange={() => togglePlatform(p.id)}
                    />
                    <span>{p.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {weappComplianceRisk && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--xq-amber)]/45 bg-[var(--xq-amber-soft)]/60 px-3 py-2 text-[11px] text-[var(--xq-amber)]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                合规提醒：微信小程序审核规范限制虚拟商品/会员付费促销引导，建议仅推送至桌面端与移动 H5。
              </span>
            </span>
            <button
              type="button"
              onClick={() => setPlatforms((prev) => prev.filter((p) => p !== 'weapp'))}
              className="rounded border border-[var(--xq-amber)]/50 bg-[var(--xq-bg-surface)] px-2 py-0.5 font-semibold text-[var(--xq-amber)] hover:brightness-105 cursor-pointer"
            >
              移除微信小程序
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <label className="md:col-span-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[var(--xq-text-secondary)]">消息标题</span>
              <span
                className={`font-mono-num text-[11px] ${
                  title.length > 80 ? 'text-[var(--xq-crimson)] font-semibold' : 'text-[var(--xq-text-muted)]'
                }`}
              >
                {title.length} / 80
              </span>
            </div>
            <input
              type="text"
              required
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="如：双十二限时回馈 · Pro 年卡立享 5 折"
              className={INPUT_CLS}
            />
          </label>

          {sendMode === 'broadcast' && (
            <label className="space-y-1.5">
              <span className="text-[var(--xq-text-secondary)]">展示有效期（天）</span>
              <input
                type="number"
                min="1"
                max="365"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                className={`${INPUT_CLS} font-mono-num`}
              />
            </label>
          )}
        </div>

        <label className="block space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[var(--xq-text-secondary)]">消息正文</span>
            <span
              className={`font-mono-num text-[11px] ${
                body.length > 1000 ? 'text-[var(--xq-crimson)] font-semibold' : 'text-[var(--xq-text-muted)]'
              }`}
            >
              {body.length} / 1000
            </span>
          </div>
          <textarea
            rows={3}
            required
            maxLength={1000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="输入要推送给用户的通知正文内容…"
            className={INPUT_CLS}
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <label className="space-y-1.5">
            <span className="text-[var(--xq-text-secondary)]">附加动作按钮</span>
            <select
              value={actionType}
              onChange={(e) =>
                setActionType(e.target.value as 'none' | 'open_upgrade' | 'open_url' | 'open_sync')
              }
              className={INPUT_CLS}
            >
              <option value="none">无动作按钮</option>
              <option value="open_upgrade">打开会员升级 / 续费面板（小程序自动隐藏）</option>
              <option value="open_sync">打开账号与权益详情</option>
              <option value="open_url">打开外部链接</option>
            </select>
          </label>

          {actionType !== 'none' && (
            <label className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[var(--xq-text-secondary)]">按钮文案</span>
                <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                  {actionLabel.length} / 32
                </span>
              </div>
              <input
                type="text"
                maxLength={32}
                value={actionLabel}
                onChange={(e) => setActionLabel(e.target.value)}
                placeholder="如：立即续费"
                className={INPUT_CLS}
              />
            </label>
          )}

          {actionType === 'open_url' && (
            <label className="space-y-1.5">
              <span className="text-[var(--xq-text-secondary)]">目标 URL</span>
              <input
                type="url"
                required
                maxLength={300}
                value={actionTarget}
                onChange={(e) => setActionTarget(e.target.value)}
                placeholder="https://xiangqix.com/..."
                className={`${INPUT_CLS} font-mono-num`}
              />
            </label>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-[var(--xq-border)]">
          <button
            type="submit"
            disabled={sending}
            className="px-4 py-2 rounded-lg bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? '推送中…' : sendMode === 'direct' ? '发送私信' : '发布推送'}</span>
          </button>
        </div>
      </form>

      {/* 历史记录：切换 Tab + 筛选栏 */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5">
            <button
              type="button"
              onClick={() => setHistoryTab('campaigns')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                historyTab === 'campaigns'
                  ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                  : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>群发公告（{campaigns.length}）</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('direct')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                historyTab === 'direct'
                  ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                  : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              <span>近期单人私信（{directMessages.length}）</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative min-w-[180px] flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--xq-text-muted)]" />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder={historyTab === 'campaigns' ? '搜索标题 / 正文…' : '搜索用户 / 标题…'}
                className={`${INPUT_CLS} pl-8 pr-7 py-1.5 text-xs`}
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => setFilterQuery('')}
                  aria-label="清空筛选"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              aria-label="按分类筛选"
              className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--xq-text-primary)]"
            >
              <option value="all">全部分类</option>
              <option value="promo">优惠促销</option>
              <option value="membership">会员通知</option>
              <option value="content">谱库上新</option>
              <option value="system">系统公告</option>
            </select>

            {historyTab === 'campaigns' && (
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as 'all' | CampaignDerivedStatus)}
                aria-label="按状态筛选"
                className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--xq-text-primary)]"
              >
                <option value="all">全部状态（{campaigns.length}）</option>
                <option value="active">展示中（{statusCounts.active}）</option>
                <option value="expired">已过期（{statusCounts.expired}）</option>
                <option value="inactive">已撤回（{statusCounts.inactive}）</option>
              </select>
            )}
          </div>
        </div>
      </section>

      {/* 群发公告列表 */}
      {historyTab === 'campaigns' && (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-x-auto">
            {loading && campaigns.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--xq-text-muted)] flex items-center justify-center gap-2">
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>加载已发布消息…</span>
              </div>
            ) : filteredCampaigns.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--xq-text-muted)]">
                暂无符合条件的群发公告记录
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                    <th className="px-4 py-3 font-medium">分类 / 标题</th>
                    <th className="px-4 py-3 font-medium">受众与平台</th>
                    <th className="px-4 py-3 font-medium">状态 / 已读</th>
                    <th className="px-4 py-3 font-medium">发布 / 过期时间</th>
                    <th className="px-4 py-3 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {filteredCampaigns.map((c) => {
                    const catMeta = CATEGORY_META[c.category] ?? {
                      label: c.category,
                      cls: 'border-[var(--xq-border)] bg-[var(--xq-bg-elevated)] text-[var(--xq-text-secondary)]',
                    };
                    const isBusy = busyCampaignId === c.id;
                    return (
                      <tr key={c.id} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                        <td className="px-4 py-3 max-w-sm">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${catMeta.cls}`}
                            >
                              {catMeta.label}
                            </span>
                            <span className="font-semibold text-[var(--xq-text-primary)] truncate">
                              {c.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--xq-text-muted)] mt-1 line-clamp-2">
                            {c.body}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-[var(--xq-text-primary)] font-medium">
                            {AUDIENCE_LABEL[c.audience] || c.audience}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {c.platforms.map((pf) => (
                              <span
                                key={pf}
                                className="rounded bg-[var(--xq-bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--xq-text-secondary)]"
                              >
                                {PLATFORM_LABEL[pf] || pf}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div>{renderStatusBadge(c)}</div>
                          <div className="mt-1 font-mono-num text-[11px] text-[var(--xq-text-secondary)]">
                            已读 {c.readCount.toLocaleString()} 人
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-[var(--xq-text-muted)] font-mono-num whitespace-nowrap">
                          <div>发：{formatTime(c.publishedAt)}</div>
                          <div>止：{formatTime(c.expiresAt)}</div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDuplicateToComposer(c)}
                              title="复制到编辑器重新发布"
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2 py-1 text-[11px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] cursor-pointer disabled:opacity-50"
                            >
                              <CopyPlus className="h-3 w-3" />
                              <span>复用</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestToggleActive(c)}
                              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                                c.active
                                  ? 'border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
                                  : 'border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                              }`}
                            >
                              {c.active ? '撤回' : '恢复'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => requestDeleteCampaign(c)}
                              title="永久删除该公告"
                              className="inline-flex items-center justify-center rounded-md border border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] p-1 text-[var(--xq-crimson)] hover:brightness-110 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {filteredCampaigns.length === 0 ? (
              <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-xs text-[var(--xq-text-muted)]">
                暂无符合条件的群发公告记录
              </div>
            ) : (
              filteredCampaigns.map((c) => {
                const catMeta = CATEGORY_META[c.category] ?? {
                  label: c.category,
                  cls: 'border-[var(--xq-border)] bg-[var(--xq-bg-elevated)] text-[var(--xq-text-secondary)]',
                };
                const isBusy = busyCampaignId === c.id;
                return (
                  <article
                    key={c.id}
                    className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${catMeta.cls}`}
                        >
                          {catMeta.label}
                        </span>
                        <span className="font-semibold text-[var(--xq-text-primary)] truncate">
                          {c.title}
                        </span>
                      </div>
                      {renderStatusBadge(c)}
                    </div>
                    <p className="text-[11px] text-[var(--xq-text-muted)] line-clamp-2">{c.body}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--xq-text-secondary)]">
                      <span>{AUDIENCE_LABEL[c.audience] || c.audience}</span>
                      <span>·</span>
                      <span>{c.platforms.map((pf) => PLATFORM_LABEL[pf] || pf).join('/')}</span>
                      <span>·</span>
                      <span className="font-mono-num">已读 {c.readCount}</span>
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                      发 {formatTime(c.publishedAt)} · 止 {formatTime(c.expiresAt)}
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-[var(--xq-border)]">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDuplicateToComposer(c)}
                        className="rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[11px] text-[var(--xq-text-secondary)] cursor-pointer"
                      >
                        复用
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => requestToggleActive(c)}
                        className="rounded-md border border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-amber)] cursor-pointer"
                      >
                        {c.active ? '撤回' : '恢复'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => requestDeleteCampaign(c)}
                        className="rounded-md border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-crimson)] cursor-pointer"
                      >
                        删除
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </>
      )}

      {/* 近期单人私信记录 */}
      {historyTab === 'direct' && (
        <>
          <div className="hidden md:block rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-x-auto">
            {filteredDirectMessages.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--xq-text-muted)]">
                暂无符合条件的单人私信记录
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                    <th className="px-4 py-3 font-medium">接收用户</th>
                    <th className="px-4 py-3 font-medium">分类 / 标题与正文</th>
                    <th className="px-4 py-3 font-medium">来源 / 平台</th>
                    <th className="px-4 py-3 font-medium">已读状态</th>
                    <th className="px-4 py-3 font-medium text-right">发送时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {filteredDirectMessages.map((m) => {
                    const catMeta = CATEGORY_META[m.category] ?? {
                      label: m.category,
                      cls: 'border-[var(--xq-border)] bg-[var(--xq-bg-elevated)] text-[var(--xq-text-secondary)]',
                    };
                    return (
                      <tr key={m.id} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">
                          {onInspectUser ? (
                            <button
                              type="button"
                              onClick={() => onInspectUser(m.userId)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-medium text-[var(--xq-celadon)] group-hover:underline">
                                {m.userNickname || '未命名用户'}
                              </div>
                              <div className="font-mono-num text-[10px] text-[var(--xq-text-muted)]">
                                {truncateId(m.userId, 8, 4)}
                              </div>
                            </button>
                          ) : (
                            <div>
                              <div className="font-medium text-[var(--xq-text-primary)]">
                                {m.userNickname || '未命名用户'}
                              </div>
                              <div className="font-mono-num text-[10px] text-[var(--xq-text-muted)]">
                                {truncateId(m.userId, 8, 4)}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 max-w-sm">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${catMeta.cls}`}
                            >
                              {catMeta.label}
                            </span>
                            <span className="font-semibold text-[var(--xq-text-primary)] truncate">
                              {m.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--xq-text-muted)] mt-1 line-clamp-2">
                            {m.body}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="text-[11px] text-[var(--xq-text-secondary)]">
                            {m.dedupeKey ? '系统自动触发' : '管理员手动发送'}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {m.platforms.map((pf) => (
                              <span
                                key={pf}
                                className="rounded bg-[var(--xq-bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--xq-text-secondary)]"
                              >
                                {PLATFORM_LABEL[pf] || pf}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {m.readAt ? (
                            <div>
                              <span className="inline-flex rounded-full border border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--xq-jade)]">
                                已读
                              </span>
                              <div className="mt-0.5 font-mono-num text-[10px] text-[var(--xq-text-muted)]">
                                {formatTime(m.readAt)}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex rounded-full border border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--xq-text-muted)]">
                              未读
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num text-[11px] text-[var(--xq-text-muted)] whitespace-nowrap">
                          {formatTime(m.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="md:hidden space-y-2.5">
            {filteredDirectMessages.length === 0 ? (
              <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-xs text-[var(--xq-text-muted)]">
                暂无符合条件的单人私信记录
              </div>
            ) : (
              filteredDirectMessages.map((m) => (
                <article
                  key={m.id}
                  className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectUser?.(m.userId)}
                      className="font-semibold text-[var(--xq-celadon)] truncate cursor-pointer"
                    >
                      {m.userNickname || truncateId(m.userId, 8, 4)}
                    </button>
                    <span className="text-[10px] text-[var(--xq-text-muted)]">
                      {m.readAt ? '已读' : '未读'}
                    </span>
                  </div>
                  <div className="font-semibold text-[var(--xq-text-primary)]">{m.title}</div>
                  <p className="text-[11px] text-[var(--xq-text-muted)] line-clamp-2">{m.body}</p>
                  <div className="font-mono-num text-[10px] text-[var(--xq-text-muted)]">
                    {formatTime(m.createdAt)} · {m.dedupeKey ? '系统自动' : '手动私信'}
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      )}

      {confirmState && (
        <ConfirmDialog
          {...confirmState}
          loading={confirmLoading}
          onCancel={() => {
            if (!confirmLoading) setConfirmState(null);
          }}
        />
      )}
    </div>
  );
}
