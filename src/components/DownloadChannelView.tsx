import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, RefreshCw, Save, Settings2, ShieldCheck } from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type { DownloadChannel, DownloadChannelMode } from '../types/admin';

interface DownloadChannelViewProps {
  api: AdminApiClient;
  refreshSignal: number;
}

export function DownloadChannelView({ api, refreshSignal }: DownloadChannelViewProps) {
  const [channel, setChannel] = useState<DownloadChannel | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<DownloadChannelMode | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // 配置表单草稿（版本号与安装包文件名由 version.json 维护，无需在此填写）
  const [cdnBase, setCdnBase] = useState('');
  const [authKeyA, setAuthKeyA] = useState('');
  const [authKeyB, setAuthKeyB] = useState('');

  const applyToForm = useCallback((cfg: DownloadChannel) => {
    setCdnBase(cfg.cdnBase || '');
    // 鉴权密钥不回显，留空表示"不修改"
    setAuthKeyA('');
    setAuthKeyB('');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const cfg = await api.getDownloadChannel();
      setChannel(cfg);
      applyToForm(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载下载通道配置失败');
    } finally {
      setLoading(false);
    }
  }, [api, applyToForm]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const switchMode = useCallback(
    async (mode: DownloadChannelMode) => {
      setSaving(true);
      setError(null);
      try {
        const updated = await api.updateDownloadChannel({ mode });
        setChannel(updated);
        setConfirmMode(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : '切换下载通道失败');
      } finally {
        setSaving(false);
      }
    },
    [api],
  );

  const saveConfig = useCallback(async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const payload: {
        cdnBase: string;
        cdnAuthKeyA?: string;
        cdnAuthKeyB?: string;
      } = {
        cdnBase: cdnBase.trim(),
      };
      // 仅在用户填写时才更新密钥（空 = 保留原值）
      if (authKeyA.trim()) payload.cdnAuthKeyA = authKeyA.trim();
      if (authKeyB.trim()) payload.cdnAuthKeyB = authKeyB.trim();
      const updated = await api.updateDownloadChannel(payload);
      setChannel(updated);
      applyToForm(updated);
      setSavedNotice('配置已保存，切换即生效（无需重启）。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存下载通道配置失败');
    } finally {
      setSaving(false);
    }
  }, [api, cdnBase, authKeyA, authKeyB, applyToForm]);

  const currentMode = channel?.mode ?? 'ecs';
  const isCdn = currentMode === 'cdn';
  const configReady = Boolean(channel?.cdnBase && channel?.cdnAuthConfigured);

  return (
    <section
      aria-label="下载通道切换"
      className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* 当前状态 */}
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              isCdn ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent)]' : 'bg-[var(--xq-jade)]/15 text-[var(--xq-jade)]'
            }`}
          >
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold">下载通道</span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isCdn
                    ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent)]'
                    : 'bg-[var(--xq-jade)]/15 text-[var(--xq-jade)]'
                }`}
              >
                {isCdn ? 'CDN 加速' : 'ECS 直连'}
              </span>
            </div>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-[var(--xq-text-muted)]">
              {isCdn
                ? `下载走 CDN（${channel?.cdnBase ?? ''}），ECS 只回 302 跳转，节省带宽。`
                : '下载经 ECS 从 OSS 内网转发，公网走 ECS 固定带宽。'}
              {channel && (
                <span className="ml-1">
                  {channel.cdnAuthConfigured ? '已配置 URL 鉴权。' : '未配置 URL 鉴权（CDN 模式建议开启）。'}
                </span>
              )}
            </p>
            {isCdn && !configReady && (
              <p className="mt-1 flex items-center gap-1.5 text-[12px] font-medium text-[var(--xq-crimson)]">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                CDN 参数尚未配置完整，当前下载不会跳转 CDN。请点「参数配置」填写。
              </p>
            )}
          </div>
        </div>

        {/* 切换按钮 */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => switchMode('ecs')}
            disabled={saving || currentMode === 'ecs'}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium transition-colors disabled:opacity-50 ${
              currentMode === 'ecs'
                ? 'border-[var(--xq-jade)] bg-[var(--xq-jade)]/15 text-[var(--xq-jade)]'
                : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-jade)]'
            }`}
          >
            ECS 直连
          </button>
          <button
            type="button"
            onClick={() => setConfirmMode('cdn')}
            disabled={saving || currentMode === 'cdn'}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium transition-colors disabled:opacity-50 ${
              currentMode === 'cdn'
                ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-bg)] text-[var(--xq-accent)]'
                : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)]'
            }`}
          >
            CDN 加速
          </button>
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            disabled={loading || saving}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-60"
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            参数配置
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showConfig ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading || saving}
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-60"
            aria-label="刷新通道配置"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="mt-3 rounded-lg border border-[var(--xq-jade)]/40 bg-[var(--xq-jade)]/10 px-3 py-2 text-[12px] text-[var(--xq-jade)]">
          {savedNotice}
        </div>
      )}

      {/* 参数配置表单：域名与鉴权密钥只需配置一次，此后发版无需再动这里 */}
      {showConfig && (
        <div className="mt-4 border-t border-[var(--xq-border)] pt-4">
          <p className="mb-3 text-[12px] leading-relaxed text-[var(--xq-text-secondary)]">
            在阿里云控制台完成域名、证书、URL 鉴权配置后，将参数填入下方并保存。鉴权密钥留空表示保留原值（不回显明文）。
            版本号与安装包文件名由发布流程写入 <code>version.json</code>，<strong>每次发版无需在此维护</strong>。
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">CDN 加速域名</span>
              <input
                type="url"
                value={cdnBase}
                onChange={(e) => setCdnBase(e.target.value)}
                placeholder="https://cdn.xiangqix.com"
                className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] text-[var(--xq-text-primary)] outline-none focus:border-[var(--xq-accent)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">鉴权密钥 A（留空保留原值）</span>
              <input
                type="text"
                value={authKeyA}
                onChange={(e) => setAuthKeyA(e.target.value)}
                placeholder="留空则不修改"
                autoComplete="off"
                className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] text-[var(--xq-text-primary)] outline-none focus:border-[var(--xq-accent)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">鉴权密钥 B（留空保留原值）</span>
              <input
                type="text"
                value={authKeyB}
                onChange={(e) => setAuthKeyB(e.target.value)}
                placeholder="留空则不修改"
                autoComplete="off"
                className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] text-[var(--xq-text-primary)] outline-none focus:border-[var(--xq-accent)]"
              />
            </label>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={saveConfig}
              disabled={saving}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent)] px-3.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? '保存中…' : '保存配置'}
            </button>
            <button
              type="button"
              onClick={() => applyToForm(channel!)}
              disabled={saving || !channel}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--xq-border-strong)] px-3 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]"
            >
              撤销修改
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--xq-crimson)]/40 bg-[var(--xq-bg-canvas)] px-3 py-2 text-[12px] text-[var(--xq-crimson)]">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 切换确认（切到 CDN 需二次确认） */}
      {confirmMode === 'cdn' && (
        <div className="mt-3 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] p-3">
          <p className="text-[12px] leading-relaxed text-[var(--xq-text-secondary)]">
            确认切换到 CDN 加速？将立即对所有安装包下载返回 302 跳转到 CDN。请确保：
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-[12px] text-[var(--xq-text-muted)]">
            <li>CDN 加速域名已生效且证书正确</li>
            <li>当前版本安装包已上传 CDN 源站（OSS）</li>
            <li>若配置了 URL 鉴权，鉴权密钥已写入</li>
          </ul>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => switchMode('cdn')}
              disabled={saving}
              className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--xq-accent)] px-3 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {saving ? '切换中…' : '确认切换'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode(null)}
              disabled={saving}
              className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--xq-border-strong)] px-3 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]"
            >
              取消
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
