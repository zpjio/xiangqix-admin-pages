import React, { useCallback, useEffect, useState } from 'react';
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

export const AiGatewayView: React.FC<AiGatewayViewProps> = ({ token, apiBase = '', refreshSignal = 0, onNotify, onUnauthorized }) => {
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
    <div className="space-y-6">
      {/* 顶部标题与本地 ONNX 状态 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">AI 网关与 Token 用量中心</h2>
          <p className="text-xs opacity-70">
            统一管理多模态识谱与 LLM 讲解供应商、热切换路由、日预算熔断及本地 ONNX 0 成本命中率
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`rounded-full px-3 py-1 font-medium ${
              config?.localOnnxReady
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'bg-amber-500/15 text-amber-500'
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
            className="rounded border px-2 py-1 bg-transparent"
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
            className="rounded border px-3 py-1 hover:opacity-80 disabled:opacity-50"
          >
            {loading ? '刷新中…' : '刷新'}
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-4 py-2 text-sm ${
            banner.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-500'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* KPI 卡片 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border p-4">
          <div className="text-xs opacity-60">总调用次数（近 {days} 天）</div>
          <div className="mt-1 text-2xl font-semibold">{summary?.totalCalls ?? 0}</div>
          <div className="mt-1 text-xs opacity-60">
            本地 {summary?.localOnnxCalls ?? 0} · 云端 {summary?.cloudCalls ?? 0}
          </div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs opacity-60">本地 ONNX 0 成本命中率</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-500">
            {summary?.localOnnxHitRatePct ?? 0}%
          </div>
          <div className="mt-1 text-xs opacity-60">平均耗时 {summary?.avgLatencyMs ?? 0} ms</div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs opacity-60">累计 Token 消耗</div>
          <div className="mt-1 text-2xl font-semibold">
            {(summary?.totalTokens ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-xs opacity-60">
            入 {(summary?.promptTokens ?? 0).toLocaleString()} / 出 {(summary?.completionTokens ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border p-4">
          <div className="text-xs opacity-60">估算云端花费</div>
          <div className="mt-1 text-2xl font-semibold">¥{(summary?.totalCostYuan ?? 0).toFixed(4)}</div>
          <div className="mt-1 text-xs opacity-60">按各路由单价实时统计</div>
        </div>
      </div>

      {/* 供应商池管理 */}
      <section className="rounded-xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">1. 模型供应商池（API Key 加密落库）</h3>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="rounded border px-2 py-0.5 hover:opacity-80"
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

        <form onSubmit={handleSaveProvider} className="grid grid-cols-1 gap-2 md:grid-cols-6">
          <input
            className="rounded border px-2.5 py-1.5 text-sm bg-transparent"
            placeholder="ID（如 dashscope）"
            value={providerForm.id}
            onChange={(e) => setProviderForm((p) => ({ ...p, id: e.target.value }))}
          />
          <input
            className="rounded border px-2.5 py-1.5 text-sm bg-transparent"
            placeholder="显示名称"
            value={providerForm.name}
            onChange={(e) => setProviderForm((p) => ({ ...p, name: e.target.value }))}
          />
          <input
            className="rounded border px-2.5 py-1.5 text-sm bg-transparent md:col-span-2"
            placeholder="Base URL（OpenAI 兼容，含 /v1）"
            value={providerForm.baseUrl}
            onChange={(e) => setProviderForm((p) => ({ ...p, baseUrl: e.target.value }))}
          />
          <input
            type="password"
            className="rounded border px-2.5 py-1.5 text-sm bg-transparent"
            placeholder="API Key（更新留空则保持原值）"
            value={providerForm.apiKey}
            onChange={(e) => setProviderForm((p) => ({ ...p, apiKey: e.target.value }))}
          />
          <button
            type="submit"
            disabled={savingProvider}
            className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {savingProvider ? '保存中…' : '保存供应商'}
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b opacity-60">
              <tr>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">名称</th>
                <th className="py-2 pr-3">Base URL</th>
                <th className="py-2 pr-3">密钥状态</th>
                <th className="py-2 pr-3">超时</th>
                <th className="py-2">操作</th>
              </tr>
            </thead>
            <tbody>
              {(config?.providers ?? []).map((p) => (
                <tr key={p.id} className="border-b last:border-b-0">
                  <td className="py-2 pr-3 font-mono">{p.id}</td>
                  <td className="py-2 pr-3">{p.name}</td>
                  <td className="py-2 pr-3 font-mono opacity-80">{p.baseUrl}</td>
                  <td className="py-2 pr-3 font-mono">
                    {p.hasApiKey ? p.apiKeyHint || '已配置' : '未配置'}
                  </td>
                  <td className="py-2 pr-3">{p.timeoutSec}s</td>
                  <td className="py-2 space-x-2">
                    <button
                      type="button"
                      className="underline"
                      onClick={() => handleEditProvider(p)}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="underline"
                      disabled={testingId === p.id}
                      onClick={() => void handleTestProvider(p.id)}
                    >
                      {testingId === p.id ? '测试中…' : '测通'}
                    </button>
                    <button
                      type="button"
                      className="text-rose-500 underline"
                      onClick={() => void handleDeleteProvider(p.id)}
                    >
                      删除
                    </button>
                  </td>
                </tr>
              ))}
              {(config?.providers.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-center opacity-60">
                    尚未配置数据库供应商（当前可点击上方预设快速添加；若已配环境变量 XQS_VISION_API_KEY 将自动兜底）
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 场景路由配置 */}
      <section className="rounded-xl border p-4 space-y-4">
        <h3 className="text-sm font-semibold">2. 业务场景路由与日预算熔断（修改后热生效）</h3>
        <div className="space-y-3">
          {(config?.routes ?? []).map((r) => {
            const draft = routeDrafts[r.taskKey] ?? r;
            const updateField = <K extends keyof AiTaskRouteDto>(k: K, v: AiTaskRouteDto[K]) =>
              setRouteDrafts((prev) => ({ ...prev, [r.taskKey]: { ...draft, [k]: v } }));

            return (
              <div key={r.taskKey} className="rounded-lg border p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-sm">{r.displayName}</span>
                    <span className="ml-2 font-mono opacity-60">{r.taskKey}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={(e) => updateField('enabled', e.target.checked)}
                      />
                      启用
                    </label>
                    <button
                      type="button"
                      disabled={savingRouteKey === r.taskKey}
                      onClick={() => void handleSaveRoute(r.taskKey)}
                      className="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      {savingRouteKey === r.taskKey ? '保存中…' : '保存路由'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
                  <label className="space-y-1">
                    <span className="opacity-60">主供应商</span>
                    <select
                      className="w-full rounded border px-2 py-1 bg-transparent"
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
                    <span className="opacity-60">主模型名</span>
                    <input
                      className="w-full rounded border px-2 py-1 bg-transparent font-mono"
                      value={draft.modelName}
                      onChange={(e) => updateField('modelName', e.target.value)}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="opacity-60">备用供应商</span>
                    <select
                      className="w-full rounded border px-2 py-1 bg-transparent"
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
                    <span className="opacity-60">备用模型名</span>
                    <input
                      className="w-full rounded border px-2 py-1 bg-transparent font-mono"
                      value={draft.fallbackModelName}
                      onChange={(e) => updateField('fallbackModelName', e.target.value)}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="opacity-60">日预算上限（分，0不限）</span>
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded border px-2 py-1 bg-transparent"
                      value={draft.dailyBudgetFen}
                      onChange={(e) => updateField('dailyBudgetFen', Number(e.target.value))}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="opacity-60">
                      {r.taskKey === 'vision_fallback' ? 'ONNX 置信度阈值(%)' : 'Max Tokens'}
                    </span>
                    {r.taskKey === 'vision_fallback' ? (
                      <input
                        type="number"
                        min={50}
                        max={99}
                        className="w-full rounded border px-2 py-1 bg-transparent"
                        value={draft.localOnnxMinConfidence}
                        onChange={(e) => updateField('localOnnxMinConfidence', Number(e.target.value))}
                      />
                    ) : (
                      <input
                        type="number"
                        min={64}
                        max={4096}
                        className="w-full rounded border px-2 py-1 bg-transparent"
                        value={draft.maxTokens}
                        onChange={(e) => updateField('maxTokens', Number(e.target.value))}
                      />
                    )}
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <label className="space-y-1">
                    <span className="opacity-60">输入单价（分 / 1M tokens）</span>
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded border px-2 py-1 bg-transparent"
                      value={draft.inputPricePer1mFen}
                      onChange={(e) => updateField('inputPricePer1mFen', Number(e.target.value))}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="opacity-60">输出单价（分 / 1M tokens）</span>
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded border px-2 py-1 bg-transparent"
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
      <section className="rounded-xl border p-4 space-y-3">
        <h3 className="text-sm font-semibold">3. 最近 30 条调用与 Token 明细</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b opacity-60">
              <tr>
                <th className="py-2 pr-3">时间</th>
                <th className="py-2 pr-3">场景</th>
                <th className="py-2 pr-3">引擎 / 模型</th>
                <th className="py-2 pr-3">Tokens</th>
                <th className="py-2 pr-3">费用(分)</th>
                <th className="py-2 pr-3">耗时</th>
                <th className="py-2">状态</th>
              </tr>
            </thead>
            <tbody>
              {(usage?.recentLogs ?? []).map((log) => (
                <tr key={log.id} className="border-b last:border-b-0">
                  <td className="py-1.5 pr-3 opacity-70">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-1.5 pr-3 font-mono">{log.taskKey}</td>
                  <td className="py-1.5 pr-3">
                    <span
                      className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] ${
                        log.engineUsed === 'local_onnx'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-blue-500/15 text-blue-500'
                      }`}
                    >
                      {log.engineUsed}
                    </span>
                    <span className="font-mono opacity-80">{log.modelName || '-'}</span>
                  </td>
                  <td className="py-1.5 pr-3">{log.totalTokens.toLocaleString()}</td>
                  <td className="py-1.5 pr-3">{log.costFen.toFixed(4)}</td>
                  <td className="py-1.5 pr-3">{log.latencyMs}ms</td>
                  <td className="py-1.5">
                    {log.status === 'ok' ? (
                      <span className="text-emerald-500">ok</span>
                    ) : (
                      <span className="text-rose-500">{log.errorCode || log.status}</span>
                    )}
                  </td>
                </tr>
              ))}
              {(usage?.recentLogs.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={7} className="py-4 text-center opacity-60">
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
