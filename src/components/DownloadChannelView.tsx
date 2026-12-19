import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Eye,
  EyeOff,
  Save,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type { DownloadChannel, DownloadChannelMode, ToastItem } from '../types/admin';
import { ConfirmDialog } from './ConfirmDialog';

interface DownloadChannelViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onNotify?: (message: string, tone?: ToastItem['tone']) => void;
}

export function DownloadChannelView({
  api,
  refreshSignal,
  onNotify,
}: DownloadChannelViewProps) {
  const [channel, setChannel] = useState<DownloadChannel | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<DownloadChannelMode | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [showKeyA, setShowKeyA] = useState(false);
  const [showKeyB, setShowKeyB] = useState(false);

  const [cdnBase, setCdnBase] = useState('');
  const [authKeyA, setAuthKeyA] = useState('');
  const [authKeyB, setAuthKeyB] = useState('');

  const applyToForm = useCallback((cfg: DownloadChannel) => {
    setCdnBase(cfg.cdnBase || '');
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
        onNotify?.(
          mode === 'cdn' ? '已切换至 CDN 加速通道并立即生效' : '已切回 ECS 直连通道并立即生效',
          'success',
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '切换下载通道失败';
        setError(msg);
        onNotify?.(msg, 'error');
      } finally {
        setSaving(false);
      }
    },
    [api, onNotify],
  );

  const saveConfig = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      const trimmedBase = cdnBase.trim();
      if (trimmedBase && !trimmedBase.startsWith('https://')) {
        throw new Error('CDN 加速域名必须以 https:// 开头');
      }
      const payload: {
        cdnBase: string;
        cdnAuthKeyA?: string;
        cdnAuthKeyB?: string;
      } = {
        cdnBase: trimmedBase,
      };
      if (authKeyA.trim()) payload.cdnAuthKeyA = authKeyA.trim();
      if (authKeyB.trim()) payload.cdnAuthKeyB = authKeyB.trim();
      const updated = await api.updateDownloadChannel(payload);
      setChannel(updated);
      applyToForm(updated);
      setShowKeyA(false);
      setShowKeyB(false);
      onNotify?.('下载通道参数已保存，无需重启即生效', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '保存下载通道配置失败';
      setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [api, cdnBase, authKeyA, authKeyB, applyToForm, onNotify]);

  const currentMode = channel?.mode ?? 'ecs';
  const isCdn = currentMode === 'cdn';
  const configReady = Boolean(channel?.cdnBase && channel?.cdnAuthConfigured);

  return (
    <section
      aria-label="下载通道管理"
      className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        {/* 当前状态 */}
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              isCdn
                ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                : 'bg-[var(--xq-jade)]/15 text-[var(--xq-jade)]'
            }`}
          >
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold">分发通道</span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isCdn
                    ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                    : 'bg-[var(--xq-jade)]/15 text-[var(--xq-jade)]'
                }`}
              >
                {loading && !channel ? '加载中…' : isCdn ? 'CDN 加速' : 'ECS 直连'}
              </span>
              {channel && (
                <span className="text-[11px] text-[var(--xq-text-muted)]">
                  {channel.cdnAuthConfigured ? 'URL 鉴权已开启' : '未配置 URL 鉴权'}
                </span>
              )}
            </div>
            <p className="mt-1 text-[12px] text-[var(--xq-text-muted)] truncate">
              {isCdn
                ? `当前 302 跳转至 ${channel?.cdnBase || '未配置域名'}，节省 ECS 带宽`
                : '当前经 ECS 从 OSS 内网流式转发，公网走 ECS 固定带宽'}
            </p>
            {isCdn && !configReady && (
              <p className="mt-1 flex items-center gap-1.5 text-[12px] font-medium text-[var(--xq-crimson)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                CDN 参数未配置完整，当前下载将回落 ECS。请点「参数配置」补全。
              </p>
            )}
          </div>
        </div>

        {/* 切换操作 */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="切换下载通道模式"
            className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setConfirmMode('ecs')}
              disabled={saving || loading || currentMode === 'ecs'}
              className={`min-h-[34px] rounded-md px-3 text-[12px] font-medium transition-colors whitespace-nowrap disabled:cursor-default ${
                currentMode === 'ecs'
                  ? 'bg-[var(--xq-jade)]/15 text-[var(--xq-jade)] font-semibold'
                  : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              ECS 直连
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode('cdn')}
              disabled={saving || loading || currentMode === 'cdn'}
              className={`min-h-[34px] rounded-md px-3 text-[12px] font-medium transition-colors whitespace-nowrap disabled:cursor-default ${
                currentMode === 'cdn'
                  ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-semibold'
                  : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              CDN 加速
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            disabled={loading || saving}
            aria-expanded={showConfig}
            className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>参数配置</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showConfig ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* 可折叠参数表单 */}
      {showConfig && (
        <div className="mt-4 border-t border-[var(--xq-border)] pt-4">
          <p className="mb-3 text-[12px] leading-relaxed text-[var(--xq-text-muted)]">
            填写阿里云 CDN 域名（须 <code className="font-mono-num">https://</code>）与 URL 鉴权密钥；密钥不回显明文，留空表示保留原值。版本清单由 <code className="font-mono-num">version.json</code> 自动维护。
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">
                CDN 加速域名
              </span>
              <input
                type="url"
                value={cdnBase}
                onChange={(e) => setCdnBase(e.target.value)}
                placeholder="https://cdn.xiangqix.com"
                className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] text-[var(--xq-text-primary)] outline-none focus:border-[var(--xq-accent)]"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">
                鉴权密钥 A（留空保留原值）
              </span>
              <div className="relative">
                <input
                  type={showKeyA ? 'text' : 'password'}
                  value={authKeyA}
                  onChange={(e) => setAuthKeyA(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-3 pr-9 py-2 text-[13px] text-[var(--xq-text-primary)] outline-none focus:border-[var(--xq-accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyA((v) => !v)}
                  aria-label={showKeyA ? '隐藏密钥 A' : '显示密钥 A'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
                >
                  {showKeyA ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </label>

            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">
                鉴权密钥 B（留空保留原值）
              </span>
              <div className="relative">
                <input
                  type={showKeyB ? 'text' : 'password'}
                  value={authKeyB}
                  onChange={(e) => setAuthKeyB(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-3 pr-9 py-2 text-[13px] text-[var(--xq-text-primary)] outline-none focus:border-[var(--xq-accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyB((v) => !v)}
                  aria-label={showKeyB ? '隐藏密钥 B' : '显示密钥 B'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
                >
                  {showKeyB ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </label>
          </div>
          <div className="mt-3.5 flex items-center gap-2">
            <button
              type="button"
              onClick={saveConfig}
              disabled={saving}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 text-[12px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{saving ? '保存中…' : '保存配置'}</span>
            </button>
            <button
              type="button"
              onClick={() => channel && applyToForm(channel)}
              disabled={saving || !channel}
              className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--xq-border-strong)] px-3 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] disabled:opacity-50"
            >
              撤销修改
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--xq-crimson)]/40 bg-[var(--xq-bg-canvas)] px-3 py-2 text-[12px] text-[var(--xq-crimson)]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 双向切换均走统一二次确认弹窗 */}
      <ConfirmDialog
        open={confirmMode === 'cdn'}
        title="确认切换到 CDN 加速通道？"
        description="切换后将立即对命中的安装包下载返回 302 跳转至阿里云 CDN，操作会记入安全审计日志。"
        impacts={[
          `目标 CDN 域名：${channel?.cdnBase || '未配置（需先保存域名）'}`,
          '请确认 CDN 域名 HTTPS 证书与源站（OSS）同步正常',
          channel?.cdnAuthConfigured
            ? '已配置 URL 鉴权密钥，将自动附带一次性随机签名'
            : '当前未配置 URL 鉴权密钥，建议开启以防盗链',
        ]}
        confirmLabel="确认切换 CDN"
        loading={saving}
        onConfirm={() => switchMode('cdn')}
        onCancel={() => setConfirmMode(null)}
      />

      <ConfirmDialog
        open={confirmMode === 'ecs'}
        title="确认切回 ECS 直连通道？"
        description="切回后全部安装包流量将由 ECS 从 OSS 内网代理转发，高峰期可能占满 ECS 公网带宽。"
        impacts={[
          '切换立即生效，新发起的下载将不再 302 跳转至 CDN',
          '操作会记入安全审计日志',
        ]}
        danger
        confirmLabel="确认切回 ECS"
        loading={saving}
        onConfirm={() => switchMode('ecs')}
        onCancel={() => setConfirmMode(null)}
      />
    </section>
  );
}
