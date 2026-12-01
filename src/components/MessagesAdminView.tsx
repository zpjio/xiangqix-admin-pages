import { useEffect, useState } from 'react';
import { BellRing, RefreshCw, Send, UserCheck } from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type { AdminMessageCampaign, ToastItem } from '../types/admin';

interface MessagesAdminViewProps {
  api: AdminApiClient;
  refreshSignal: number;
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

const CATEGORY_LABEL: Record<string, string> = {
  system: '系统公告',
  membership: '会员通知',
  promo: '优惠促销',
  content: '谱库上新',
};

function formatTime(ms?: number | null): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return String(ms);
  }
}

export function MessagesAdminView({ api, refreshSignal, onNotify }: MessagesAdminViewProps) {
  const [campaigns, setCampaigns] = useState<AdminMessageCampaign[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  // Composer state
  const [sendMode, setSendMode] = useState<'broadcast' | 'direct'>('broadcast');
  const [targetUserId, setTargetUserId] = useState('');
  const [category, setCategory] = useState<'system' | 'membership' | 'promo' | 'content'>('promo');
  const [audience, setAudience] = useState<'all' | 'free' | 'member' | 'member_only' | 'member_yearly' | 'expiring_soon'>('member');
  const [platforms, setPlatforms] = useState<string[]>(['desktop', 'h5']);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [actionType, setActionType] = useState<'none' | 'open_upgrade' | 'open_url' | 'open_sync'>('open_upgrade');
  const [actionLabel, setActionLabel] = useState('查看优惠详情');
  const [actionTarget, setActionTarget] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('30');

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const res = await api.getMessageCampaigns();
      setCampaigns(res.campaigns || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载消息列表失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCampaigns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, refreshSignal]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (platforms.length === 0) {
      onNotify('请至少选择一个推送平台', 'error');
      return;
    }
    setSending(true);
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
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '推送失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleToggleActive = async (c: AdminMessageCampaign) => {
    try {
      await api.toggleMessageCampaign(c.id, !c.active);
      setCampaigns((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, active: !c.active } : item)),
      );
      onNotify(!c.active ? '已恢复该消息展示' : '已撤回该消息', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作失败', 'error');
    }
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
      </div>

      {/* 新建推送表单 */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-3.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--xq-border)] pb-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSendMode('broadcast')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                sendMode === 'broadcast'
                  ? 'bg-[var(--xq-accent)] text-black font-semibold'
                  : 'border border-[var(--xq-border)] text-[var(--xq-text-secondary)]'
              }`}
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>分群推送（推荐）</span>
            </button>
            <button
              type="button"
              onClick={() => setSendMode('direct')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                sendMode === 'direct'
                  ? 'bg-[var(--xq-accent)] text-black font-semibold'
                  : 'border border-[var(--xq-border)] text-[var(--xq-text-secondary)]'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>单人私信</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-[var(--xq-text-muted)]">消息分类</span>
            <select
              value={category}
              onChange={(e) =>
                handleCategoryChange(e.target.value as 'system' | 'membership' | 'promo' | 'content')
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
            >
              <option value="promo">优惠促销（默认仅桌面+H5）</option>
              <option value="membership">会员通知</option>
              <option value="content">谱库 / 功能上新</option>
              <option value="system">系统公告</option>
            </select>
          </label>

          {sendMode === 'broadcast' ? (
            <label className="space-y-1">
              <span className="text-[var(--xq-text-muted)]">目标受众</span>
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
                className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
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
            <label className="space-y-1">
              <span className="text-[var(--xq-text-muted)]">目标用户 UUID</span>
              <input
                type="text"
                required
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                placeholder="输入用户 userId"
                className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] font-mono"
              />
            </label>
          )}

          <div className="space-y-1">
            <span className="text-[var(--xq-text-muted)]">可见端（合规控制）</span>
            <div className="flex items-center gap-3 pt-1.5">
              {[
                { id: 'desktop', label: '桌面端' },
                { id: 'h5', label: '移动 H5' },
                { id: 'weapp', label: '微信小程序' },
              ].map((p) => (
                <label key={p.id} className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={platforms.includes(p.id)}
                    onChange={() => togglePlatform(p.id)}
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="md:col-span-2 space-y-1">
            <span className="text-[var(--xq-text-muted)]">消息标题</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="如：双十二限时回馈 · Pro 年卡立享 5 折"
              className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
            />
          </label>

          {sendMode === 'broadcast' && (
            <label className="space-y-1">
              <span className="text-[var(--xq-text-muted)]">展示有效期（天）</span>
              <input
                type="number"
                min="1"
                max="365"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] font-mono"
              />
            </label>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-[var(--xq-text-muted)]">消息正文</span>
          <textarea
            rows={3}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="输入要推送给用户的通知正文内容…"
            className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-[var(--xq-text-muted)]">附加动作按钮</span>
            <select
              value={actionType}
              onChange={(e) =>
                setActionType(e.target.value as 'none' | 'open_upgrade' | 'open_url' | 'open_sync')
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
            >
              <option value="none">无动作按钮</option>
              <option value="open_upgrade">打开会员升级 / 续费面板（小程序自动隐藏）</option>
              <option value="open_sync">打开账号与权益详情</option>
              <option value="open_url">打开外部链接</option>
            </select>
          </label>

          {actionType !== 'none' && (
            <label className="space-y-1">
              <span className="text-[var(--xq-text-muted)]">按钮文案</span>
              <input
                type="text"
                value={actionLabel}
                onChange={(e) => setActionLabel(e.target.value)}
                placeholder="如：立即续费"
                className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
              />
            </label>
          )}

          {actionType === 'open_url' && (
            <label className="space-y-1">
              <span className="text-[var(--xq-text-muted)]">目标 URL</span>
              <input
                type="url"
                required
                value={actionTarget}
                onChange={(e) => setActionTarget(e.target.value)}
                placeholder="https://xiangqix.com/..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
              />
            </label>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={sending}
            className="px-4 py-2 rounded-lg bg-[var(--xq-accent)] text-black font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? '推送中…' : sendMode === 'direct' ? '发送私信' : '立即发布推送'}</span>
          </button>
        </div>
      </form>

      {/* 已发布分群推送列表 */}
      <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-x-auto">
        {loading ? (
          <div className="py-10 text-center text-xs text-[var(--xq-text-muted)] flex items-center justify-center gap-2">
            <RefreshCw className="h-4 w-4 animate-spin" />
            <span>加载已发布消息…</span>
          </div>
        ) : campaigns.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--xq-text-muted)]">暂无群发推送记录</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--xq-border)] text-[var(--xq-text-muted)]">
                <th className="px-4 py-3 font-medium">分类 / 标题</th>
                <th className="px-4 py-3 font-medium">受众与平台</th>
                <th className="px-4 py-3 font-medium">已读人数</th>
                <th className="px-4 py-3 font-medium">发布 / 过期时间</th>
                <th className="px-4 py-3 font-medium text-right">状态操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--xq-border)]">
              {campaigns.map((c) => (
                <tr key={c.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 max-w-sm">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-[var(--xq-text-secondary)]">
                        {CATEGORY_LABEL[c.category] || c.category}
                      </span>
                      <span className="font-semibold text-[var(--xq-text-primary)] truncate">
                        {c.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--xq-text-muted)] mt-0.5 line-clamp-2">
                      {c.body}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-[var(--xq-text-primary)]">
                      {AUDIENCE_LABEL[c.audience] || c.audience}
                    </div>
                    <div className="text-[11px] text-[var(--xq-text-muted)] font-mono">
                      {c.platforms.join(', ')}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[var(--xq-text-primary)]">
                    {c.readCount}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[var(--xq-text-muted)] font-mono">
                    <div>发：{formatTime(c.publishedAt)}</div>
                    <div>止：{formatTime(c.expiresAt)}</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(c)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                        c.active
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                          : 'border-zinc-500/30 bg-zinc-500/15 text-zinc-400'
                      }`}
                    >
                      {c.active ? '展示中（点此撤回）' : '已撤回（点此恢复）'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
