import React, { useCallback, useEffect, useState } from 'react';
import { Cpu, RefreshCw, X } from 'lucide-react';
import {
  AiConfigResponse,
  AiProviderDto,
  AiTaskRouteDto,
  AiUsageResponse,
  deleteAiProvider,
  fetchAiConfig,
  fetchAiUsage,
  testAiProvider,
  updateAiRoute,
  upsertAiProvider,
} from '../services/aiAdminApi';

export interface AiGatewayViewProps {
  /** 当前管理员会话令牌（同其他 Admin 页面使用的 Bearer token） */
  token: string;
  /** 可选后端前缀，同域部署留空即可 */
  apiBase?: string;
  refreshSignal?: number;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onUnauthorized?: (message: string) => void;
}

const PROVIDER_PRESETS = [
  { id: 'dashscope', name: '阿里云百炼 (DashScope)', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'deepseek', name: 'DeepSeek 官方', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'zhipu', name: '智谱 BigModel', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'ark', name: '火山方舟 (豆包)', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
];

const INPUT_CLS =
  'w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none transition-colors';

export const AiGatewayView: React.FC<AiGatewayViewProps> = ({
  token,
  apiBase = '',
  refreshSignal = 0,
  onNotify,
  onUnauthorized,
}) => {
  const [config, setConfig] = useState<AiConfigResponse | null>(null);
  const [usage, setUsage] = useState<AiUsageResponse | null>(null);
  const [days, setDays] = useState<number>(7);
  const [loading, setLoading] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Provider form state
  const [providerForm, setProviderForm] = useState({
    id: '',
    name: '',
    baseUrl: '',
    apiKey: '',
    timeoutSec: 20,
    enabled: true,
  });
  const [savingProvider, setSavingProvider] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  // Route edits map keyed by taskKey
  const [routeDrafts, setRouteDrafts] = useState<Record<string, AiTaskRouteDto>>({});
  const [savingRouteKey, setSavingRouteKey] = useState<string | null>(null);

  const notify = useCallback(
    (kind: 'ok' | 'err', text: string) => {
      setBanner({ kind, text });
      onNotify?.(text, kind === 'ok' ? 'success' : 'error');
    },
    [onNotify]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, usg] = await Promise.all([
        fetchAiConfig(token, apiBase, onUnauthorized),
        fetchAiUsage(token, days, apiBase, onUnauthorized),
      ]);
      setConfig(cfg);
      setUsage(usg);
      const drafts: Record<string, AiTaskRouteDto> = {};
      for (const r of cfg.routes) {
        drafts[r.taskKey] = { ...r };
      }
      setRouteDrafts(drafts);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '加载 AI 网关配置失败');
    } finally {
      setLoading(false);
    }
  }, [token, apiBase, days, notify, onUnauthorized]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshSignal]);

  const handleEditProvider = (p: AiProviderDto) => {
    setProviderForm({
      id: p.id,
      name: p.name,
      baseUrl: p.baseUrl,
      apiKey: '',
      timeoutSec: p.timeoutSec,
      enabled: p.enabled,
    });
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!providerForm.id.trim() || !providerForm.name.trim() || !providerForm.baseUrl.trim()) {
      notify('err', '请填写供应商 ID、名称与 Base URL');
      return;
    }
    setSavingProvider(true);
    try {
      await upsertAiProvider(
        token,
        providerForm.id.trim(),
        {
          name: providerForm.name.trim(),
          baseUrl: providerForm.baseUrl.trim(),
          apiKey: providerForm.apiKey.trim() || undefined,
          timeoutSec: Number(providerForm.timeoutSec) || 20,
          enabled: providerForm.enabled,
        },
        apiBase,
        onUnauthorized
      );
      notify('ok', `供应商「${providerForm.name.trim()}」已保存`);
      setProviderForm({ id: '', name: '', baseUrl: '', apiKey: '', timeoutSec: 20, enabled: true });
      await loadAll();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '保存供应商失败');
    } finally {
      setSavingProvider(false);
    }
  };

  const handleDeleteProvider = async (id: string) => {
    if (!window.confirm(`确认删除供应商「${id}」？关联路由将自动置空。`)) return;
    try {
      await deleteAiProvider(token, id, apiBase, onUnauthorized);
      notify('ok', `已删除供应商「${id}」`);
      await loadAll();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleTestProvider = async (id: string) => {
    setTestingId(id);
    try {
      const res = await testAiProvider(token, id, apiBase, onUnauthorized);
      notify(res.ok ? 'ok' : 'err', `${id}: ${res.message}（HTTP ${res.httpStatus} · ${res.latencyMs}ms）`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '连通性测试失败');
    } finally {
      setTestingId(null);
    }
  };

  const handleSaveRoute = async (taskKey: string) => {
    const draft = routeDrafts[taskKey];
    if (!draft) return;
    setSavingRouteKey(taskKey);
    try {
      await updateAiRoute(
        token,
        taskKey,
        {
          providerId: draft.providerId || null,
          modelName: draft.modelName,
          fallbackProviderId: draft.fallbackProviderId || null,
          fallbackModelName: draft.fallbackModelName,
          temperature: Number(draft.temperature),
          maxTokens: Number(draft.maxTokens),
          inputPricePer1mFen: Number(draft.inputPricePer1mFen),
          outputPricePer1mFen: Number(draft.outputPricePer1mFen),
          dailyBudgetFen: Number(draft.dailyBudgetFen),
          localOnnxMinConfidence: Number(draft.localOnnxMinConfidence),
          enabled: draft.enabled,
        },
        apiBase,
        onUnauthorized
      );
      notify('ok', `场景路由「${draft.displayName}」已热更新生效`);
      await loadAll();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '保存路由失败');
    } finally {
      setSavingRouteKey(null);
    }
  };

  const summary = usage?.summary;

  return (
    <div className="space-y-5">
      {/* 顶部标题与本地 ONNX 状态 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--xq-text-primary)] flex items-center gap-2">
            <Cpu className="h-5 w-5 text-[var(--xq-accent)]" />
            <span>AI 网关与 Token 用量中心</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--xq-text-muted)]">
            统一管理多模态识谱与 LLM 讲解供应商、热切换路由、日预算熔断及本地 ONNX 0 成本命中率
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`rounded-full border px-3 py-1 font-medium ${
              config?.localOnnxReady
                ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                : 'border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
            }`}
          >
            本地 ONNX：
            {config?.localOnnxReady
              ? `已就绪（并发 ${config.localOnnxConcurrency}）`
              : config?.localOnnxCompiled
                ? '已编译 · 待挂载模型'
                : '未启用 local-vision 特性'}
          </span>
          <select
            className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={1}>近 24 小时</option>
            <option value={7}>近 7 天</option>
            <option value={30}>近 30 天</option>
          </select>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? '刷新中…' : '刷新'}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            banner.kind === 'ok'
              ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
              : 'border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPI 卡片 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-xs text-[var(--xq-text-muted)]">总调用次数（近 {days} 天）</div>
          <div className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--xq-text-primary)]">
            {summary?.totalCalls ?? 0}
          </div>
          <div className="mt-1 text-xs text-[var(--xq-text-muted)] font-mono-num">
            本地 {summary?.localOnnxCalls ?? 0} · 云端 {summary?.cloudCalls ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-xs text-[var(--xq-text-muted)]">本地 ONNX 0 成本命中率</div>
          <div className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--xq-jade)]">
            {summary?.localOnnxHitRatePct ?? 0}%
          </div>
          <div className="mt-1 text-xs text-[var(--xq-text-muted)] font-mono-num">
            平均耗时 {summary?.avgLatencyMs ?? 0} ms
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-xs text-[var(--xq-text-muted)]">累计 Token 消耗</div>
          <div className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--xq-text-primary)]">
            {(summary?.totalTokens ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[var(--xq-text-muted)] font-mono-num">
            入 {(summary?.promptTokens ?? 0).toLocaleString()} / 出 {(summary?.completionTokens ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-xs text-[var(--xq-text-muted)]">估算云端花费</div>
          <div className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--xq-accent)]">
            ¥{(summary?.totalCostYuan ?? 0).toFixed(4)}
          </div>
          <div className="mt-1 text-xs text-[var(--xq-text-muted)]">按各路由单价实时统计</div>
        </div>
      </div>

      {/* 供应商池管理 */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--xq-border)] pb-3">
          <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
            1. 模型供应商池（API Key 加密落库）
          </h3>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1 text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-accent)] transition-colors cursor-pointer"
                onClick={() =>
                  setProviderForm((prev) => ({
                    ...prev,
                    id: preset.id,
                    name: preset.name,
                    baseUrl: preset.baseUrl,
                  }))
                }
              >
                + {preset.name}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveProvider} className="grid grid-cols-1 gap-2.5 md:grid-cols-6">
          <input
            className={`${INPUT_CLS} font-mono-num`}
            placeholder="ID（如 dashscope）"
            value={providerForm.id}
            onChange={(e) => setProviderForm((p) => ({ ...p, id: e.target.value }))}
          />
          <input
            className={INPUT_CLS}
            placeholder="显示名称"
            value={providerForm.name}
            onChange={(e) => setProviderForm((p) => ({ ...p, name: e.target.value }))}
          />
          <input
            className={`${INPUT_CLS} font-mono-num md:col-span-2`}
            placeholder="Base URL（OpenAI 兼容，含 /v1）"
            value={providerForm.baseUrl}
            onChange={(e) => setProviderForm((p) => ({ ...p, baseUrl: e.target.value }))}
          />
          <input
            type="password"
            className={INPUT_CLS}
            placeholder="API Key（更新留空则保持原值）"
            value={providerForm.apiKey}
            onChange={(e) => setProviderForm((p) => ({ ...p, apiKey: e.target.value }))}
          />
          <button
            type="submit"
            disabled={savingProvider}
            className="rounded-lg bg-[var(--xq-accent-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer"
          >
            {savingProvider ? '保存中…' : '保存供应商'}
          </button>
        </form>

        <div className="overflow-x-auto rounded-lg border border-[var(--xq-border)]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                <th className="px-3 py-2.5 font-medium">ID</th>
                <th className="px-3 py-2.5 font-medium">名称</th>
                <th className="px-3 py-2.5 font-medium">Base URL</th>
                <th className="px-3 py-2.5 font-medium">密钥状态</th>
                <th className="px-3 py-2.5 font-medium">超时</th>
                <th className="px-3 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--xq-border)]">
              {(config?.providers ?? []).map((p) => (
                <tr key={p.id} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                  <td className="px-3 py-2.5 font-mono-num font-semibold text-[var(--xq-text-primary)]">
                    {p.id}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--xq-text-primary)]">{p.name}</td>
                  <td className="px-3 py-2.5 font-mono-num text-[var(--xq-text-secondary)]">
                    {p.baseUrl}
                  </td>
                  <td className="px-3 py-2.5 font-mono-num">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] ${
                        p.hasApiKey
                          ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                          : 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]'
                      }`}
                    >
                      {p.hasApiKey ? p.apiKeyHint || '已配置' : '未配置'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono-num text-[var(--xq-text-secondary)]">
                    {p.timeoutSec}s
                  </td>
                  <td className="px-3 py-2.5 text-right space-x-2.5">
                    <button
                      type="button"
                      className="text-[var(--xq-accent)] hover:underline font-medium cursor-pointer"
                      onClick={() => handleEditProvider(p)}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="text-[var(--xq-celadon)] hover:underline font-medium cursor-pointer disabled:opacity-50"
                      disabled={testingId === p.id}
                      onClick={() => void handleTestProvider(p.id)}
                    >
                      {testingId === p.id ? '测试中…' : '测通'}
                    </button>
                    <button
                      type="button"
                      className="text-[var(--xq-crimson)] hover:underline font-medium cursor-pointer"
                      onClick={() => void handleDeleteProvider(p.id)}
                    >
                      删除
                    </button>
                  </td>
                </tr>
              ))}
              {(config?.providers.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[var(--xq-text-muted)]">
                    尚未配置数据库供应商（当前可点击上方预设快速添加；若已配环境变量 XQS_VISION_API_KEY 将自动兜底）
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 场景路由配置 */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[var(--xq-text-primary)] border-b border-[var(--xq-border)] pb-3">
          2. 业务场景路由与日预算熔断（修改后热生效）
        </h3>
        <div className="space-y-3">
          {(config?.routes ?? []).map((r) => {
            const draft = routeDrafts[r.taskKey] ?? r;
            const updateField = <K extends keyof AiTaskRouteDto>(k: K, v: AiTaskRouteDto[K]) =>
              setRouteDrafts((prev) => ({ ...prev, [r.taskKey]: { ...draft, [k]: v } }));

            return (
              <div
                key={r.taskKey}
                className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/40 p-3.5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[var(--xq-text-primary)]">
                      {r.displayName}
                    </span>
                    <span className="font-mono-num rounded bg-[var(--xq-bg-surface)] border border-[var(--xq-border)] px-1.5 py-0.5 text-[11px] text-[var(--xq-text-muted)]">
                      {r.taskKey}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-[var(--xq-text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        className="accent-[var(--xq-accent-bg)]"
                        checked={draft.enabled}
                        onChange={(e) => updateField('enabled', e.target.checked)}
                      />
                      <span>启用</span>
                    </label>
                    <button
                      type="button"
                      disabled={savingRouteKey === r.taskKey}
                      onClick={() => void handleSaveRoute(r.taskKey)}
                      className="rounded-lg bg-[var(--xq-accent-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {savingRouteKey === r.taskKey ? '保存中…' : '保存路由'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 md:grid-cols-6">
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">主供应商</span>
                    <select
                      className={INPUT_CLS}
                      value={draft.providerId ?? ''}
                      onChange={(e) => updateField('providerId', e.target.value || null)}
                    >
                      <option value="">（未绑定/走环境变量）</option>
                      {(config?.providers ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">主模型名</span>
                    <input
                      className={`${INPUT_CLS} font-mono-num`}
                      value={draft.modelName}
                      onChange={(e) => updateField('modelName', e.target.value)}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">备用供应商</span>
                    <select
                      className={INPUT_CLS}
                      value={draft.fallbackProviderId ?? ''}
                      onChange={(e) => updateField('fallbackProviderId', e.target.value || null)}
                    >
                      <option value="">无</option>
                      {(config?.providers ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">备用模型名</span>
                    <input
                      className={`${INPUT_CLS} font-mono-num`}
                      value={draft.fallbackModelName}
                      onChange={(e) => updateField('fallbackModelName', e.target.value)}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">日预算上限（分，0不限）</span>
                    <input
                      type="number"
                      min={0}
                      className={`${INPUT_CLS} font-mono-num`}
                      value={draft.dailyBudgetFen}
                      onChange={(e) => updateField('dailyBudgetFen', Number(e.target.value))}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">
                      {r.taskKey === 'vision_fallback' ? 'ONNX 置信度阈值(%)' : 'Max Tokens'}
                    </span>
                    {r.taskKey === 'vision_fallback' ? (
                      <input
                        type="number"
                        min={50}
                        max={99}
                        className={`${INPUT_CLS} font-mono-num`}
                        value={draft.localOnnxMinConfidence}
                        onChange={(e) => updateField('localOnnxMinConfidence', Number(e.target.value))}
                      />
                    ) : (
                      <input
                        type="number"
                        min={64}
                        max={4096}
                        className={`${INPUT_CLS} font-mono-num`}
                        value={draft.maxTokens}
                        onChange={(e) => updateField('maxTokens', Number(e.target.value))}
                      />
                    )}
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">输入单价（分 / 1M tokens）</span>
                    <input
                      type="number"
                      min={0}
                      className={`${INPUT_CLS} font-mono-num`}
                      value={draft.inputPricePer1mFen}
                      onChange={(e) => updateField('inputPricePer1mFen', Number(e.target.value))}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--xq-text-muted)]">输出单价（分 / 1M tokens）</span>
                    <input
                      type="number"
                      min={0}
                      className={`${INPUT_CLS} font-mono-num`}
                      value={draft.outputPricePer1mFen}
                      onChange={(e) => updateField('outputPricePer1mFen', Number(e.target.value))}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 最近调用明细 */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
          3. 最近 30 条调用与 Token 明细
        </h3>
        <div className="overflow-x-auto rounded-lg border border-[var(--xq-border)]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                <th className="px-3 py-2.5 font-medium">时间</th>
                <th className="px-3 py-2.5 font-medium">场景</th>
                <th className="px-3 py-2.5 font-medium">引擎 / 模型</th>
                <th className="px-3 py-2.5 font-medium">Tokens</th>
                <th className="px-3 py-2.5 font-medium">费用(分)</th>
                <th className="px-3 py-2.5 font-medium">耗时</th>
                <th className="px-3 py-2.5 font-medium">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--xq-border)]">
              {(usage?.recentLogs ?? []).map((log) => (
                <tr key={log.id} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                  <td className="px-3 py-2 font-mono-num text-[var(--xq-text-muted)]">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 font-mono-num text-[var(--xq-text-primary)]">
                    {log.taskKey}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`mr-1.5 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        log.engineUsed === 'local_onnx'
                          ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                          : 'border-[var(--xq-celadon)]/35 bg-[var(--xq-celadon-soft)] text-[var(--xq-celadon)]'
                      }`}
                    >
                      {log.engineUsed}
                    </span>
                    <span className="font-mono-num text-[var(--xq-text-secondary)]">
                      {log.modelName || '-'}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono-num text-[var(--xq-text-primary)]">
                    {log.totalTokens.toLocaleString()}
                  </td>
                  <td className="px-3 py-2 font-mono-num text-[var(--xq-text-primary)]">
                    {log.costFen.toFixed(4)}
                  </td>
                  <td className="px-3 py-2 font-mono-num text-[var(--xq-text-secondary)]">
                    {log.latencyMs}ms
                  </td>
                  <td className="px-3 py-2">
                    {log.status === 'ok' ? (
                      <span className="font-medium text-[var(--xq-jade)]">ok</span>
                    ) : (
                      <span className="font-medium text-[var(--xq-crimson)]">
                        {log.errorCode || log.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {(usage?.recentLogs.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-[var(--xq-text-muted)]">
                    暂无 AI 调用记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
