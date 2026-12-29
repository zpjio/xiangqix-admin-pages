import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Info,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AiConfigResponse,
  AiProviderDto,
  AiTaskRouteDto,
  AiUsageResponse,
  TestAiProviderResponse,
  deleteAiProvider,
  fetchAiConfig,
  fetchAiUsage,
  testAiProvider,
  updateAiRoute,
  upsertAiProvider,
} from '../services/aiAdminApi';
import { ConfirmDialog } from './ConfirmDialog';
import { ResponsiveDrawer } from './ResponsiveDrawer';

export interface AiGatewayViewProps {
  /** 当前管理员会话令牌（同其他 Admin 页面使用的 Bearer token） */
  token: string;
  /** 可选后端前缀，同域部署留空即可 */
  apiBase?: string;
  refreshSignal?: number;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onUnauthorized?: (message: string) => void;
}

interface ModelPreset {
  id: string;
  label: string;
  kind: 'vision' | 'chat';
  inputFenPer1m?: number;
  outputFenPer1m?: number;
}

interface ProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  hint: string;
  models: ModelPreset[];
}

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'dashscope',
    name: '阿里云百炼 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    hint: '适合 Qwen-VL 识谱与 Qwen 文本讲解',
    models: [
      { id: 'qwen-vl-max', label: 'qwen-vl-max（识谱旗舰）', kind: 'vision', inputFenPer1m: 300, outputFenPer1m: 900 },
      { id: 'qwen-vl-plus', label: 'qwen-vl-plus（识谱均衡）', kind: 'vision', inputFenPer1m: 150, outputFenPer1m: 450 },
      { id: 'qwen2.5-vl-72b-instruct', label: 'qwen2.5-vl-72b', kind: 'vision', inputFenPer1m: 1600, outputFenPer1m: 4800 },
      { id: 'qwen-plus', label: 'qwen-plus（通用均衡）', kind: 'chat', inputFenPer1m: 80, outputFenPer1m: 200 },
      { id: 'qwen-turbo', label: 'qwen-turbo（高速低价）', kind: 'chat', inputFenPer1m: 30, outputFenPer1m: 60 },
      { id: 'qwen-max', label: 'qwen-max（高质量）', kind: 'chat', inputFenPer1m: 240, outputFenPer1m: 960 },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek 官方',
    baseUrl: 'https://api.deepseek.com/v1',
    hint: '适合棋局讲解与复盘总结',
    models: [
      { id: 'deepseek-chat', label: 'deepseek-chat（高性价比）', kind: 'chat', inputFenPer1m: 200, outputFenPer1m: 800 },
      { id: 'deepseek-reasoner', label: 'deepseek-reasoner（深度推理）', kind: 'chat', inputFenPer1m: 400, outputFenPer1m: 1600 },
    ],
  },
  {
    id: 'zhipu',
    name: '智谱 BigModel',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    hint: '支持 GLM-4V 视觉与 GLM-4 文本',
    models: [
      { id: 'glm-4v-plus', label: 'glm-4v-plus（视觉）', kind: 'vision', inputFenPer1m: 1000, outputFenPer1m: 1000 },
      { id: 'glm-4v-flash', label: 'glm-4v-flash（轻量视觉）', kind: 'vision', inputFenPer1m: 0, outputFenPer1m: 0 },
      { id: 'glm-4-plus', label: 'glm-4-plus（旗舰文本）', kind: 'chat', inputFenPer1m: 500, outputFenPer1m: 500 },
      { id: 'glm-4-flash', label: 'glm-4-flash（免费/轻量）', kind: 'chat', inputFenPer1m: 0, outputFenPer1m: 0 },
    ],
  },
  {
    id: 'ark',
    name: '火山方舟 (豆包)',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    hint: '模型名通常填写推理接入点 ep-xxxx 或模型 ID',
    models: [
      { id: 'doubao-1-5-vision-pro-32k-250115', label: 'doubao-1.5-vision-pro', kind: 'vision', inputFenPer1m: 300, outputFenPer1m: 900 },
      { id: 'doubao-1-5-pro-32k-250115', label: 'doubao-1.5-pro-32k', kind: 'chat', inputFenPer1m: 80, outputFenPer1m: 200 },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI / 兼容中转',
    baseUrl: 'https://api.openai.com/v1',
    hint: '任何 OpenAI Chat Completions 兼容接口',
    models: [
      { id: 'gpt-4o', label: 'gpt-4o（视觉+文本）', kind: 'vision' },
      { id: 'gpt-4o-mini', label: 'gpt-4o-mini（轻量）', kind: 'chat' },
    ],
  },
];

const TASK_META: Record<
  string,
  { kind: 'vision' | 'chat'; subtitle: string; wired: boolean; wiredNote?: string }
> = {
  vision_fallback: {
    kind: 'vision',
    subtitle: '本地 ONNX 置信度不足时自动回退至云端视觉大模型（已接入拍照识谱）',
    wired: true,
  },
  coach_explain: {
    kind: 'chat',
    subtitle: '针对当前盘面与引擎变例生成自然语言教练讲解（已接入云端 AI 教练，保存即热生效）',
    wired: true,
  },
  game_summary: {
    kind: 'chat',
    subtitle: '对整盘对局的关键转折点、优劣手进行复盘总结（已接入云端复盘总结，保存即热生效）',
    wired: true,
  },
  content_translate: {
    kind: 'chat',
    subtitle: '用于谱包、训练题库、每日一局、站内信的 4 语种 AI 批量翻译（未单独配置时自动回退至已配置的教练/复盘文本模型）',
    wired: true,
  },
};

const INPUT_CLS =
  'w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none transition-colors disabled:opacity-60';

function fenToYuanText(fen: number): string {
  if (!Number.isFinite(fen) || fen <= 0) return '0';
  const yuan = fen / 100;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2).replace(/0$/, '');
}

function yuanInputToFen(raw: string): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

function formatBudgetYuan(fen: number): string {
  if (!Number.isFinite(fen) || fen <= 0) return '不限';
  return `¥${fenToYuanText(fen)} / 天`;
}

function formatPricePer1m(inputFen: number, outputFen: number): string {
  if (inputFen <= 0 && outputFen <= 0) return '套餐 / 不计价';
  return `入 ¥${fenToYuanText(inputFen)} · 出 ¥${fenToYuanText(outputFen)} / 1M`;
}

function getSuggestedModels(
  providerId: string | null,
  taskKey: string,
  baseUrl?: string | null
): ModelPreset[] {
  const kind = TASK_META[taskKey]?.kind ?? 'chat';
  if (!providerId && !baseUrl) return [];
  const lowerId = (providerId ?? '').toLowerCase();
  const lowerUrl = (baseUrl ?? '').toLowerCase();
  const preset = PROVIDER_PRESETS.find((p) => {
    if (lowerId && (lowerId === p.id || lowerId.includes(p.id))) return true;
    if (lowerUrl) {
      try {
        const presetHost = new URL(p.baseUrl).hostname.toLowerCase();
        return lowerUrl.includes(presetHost);
      } catch {
        return false;
      }
    }
    return false;
  });
  if (!preset) return [];
  const exact = preset.models.filter((m) => m.kind === kind);
  return exact.length > 0 ? exact : preset.models;
}

function generateProviderId(
  presetId: string,
  baseUrl: string,
  existingIds: Set<string>
): string {
  let base = presetId.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '');
  if (!base) {
    try {
      const host = new URL(baseUrl).hostname.toLowerCase().replace(/^www\./, '');
      const parts = host.split('.').filter(Boolean);
      const picked =
        parts.length >= 2 && (parts[0] === 'api' || parts[0] === 'open')
          ? parts[1]
          : parts[0] || 'provider';
      base = picked.replace(/[^a-z0-9_-]+/g, '');
    } catch {
      base = '';
    }
  }
  if (!base) base = 'provider';
  base = base.slice(0, 36);
  if (!existingIds.has(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${base}_${i}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  return `${base}_${Date.now().toString(36)}`;
}

interface ProviderFormState {
  mode: 'create' | 'edit';
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  hasExistingKey: boolean;
  apiKeyHint: string;
  timeoutSec: number;
  enabled: boolean;
}

const EMPTY_PROVIDER_FORM: ProviderFormState = {
  mode: 'create',
  id: '',
  name: '',
  baseUrl: '',
  apiKey: '',
  hasExistingKey: false,
  apiKeyHint: '',
  timeoutSec: 20,
  enabled: true,
};

interface RouteFormState {
  taskKey: string;
  displayName: string;
  enabled: boolean;
  providerId: string;
  modelName: string;
  fallbackProviderId: string;
  fallbackModelName: string;
  dailyBudgetYuan: string;
  inputPriceYuan: string;
  outputPriceYuan: string;
  temperature: number;
  maxTokens: number;
  localOnnxMinConfidence: number;
}

function routeDtoToForm(r: AiTaskRouteDto): RouteFormState {
  return {
    taskKey: r.taskKey,
    displayName: r.displayName,
    enabled: r.enabled,
    providerId: r.providerId ?? '',
    modelName: r.modelName,
    fallbackProviderId: r.fallbackProviderId ?? '',
    fallbackModelName: r.fallbackModelName,
    dailyBudgetYuan: fenToYuanText(r.dailyBudgetFen),
    inputPriceYuan: fenToYuanText(r.inputPricePer1mFen),
    outputPriceYuan: fenToYuanText(r.outputPricePer1mFen),
    temperature: r.temperature,
    maxTokens: r.maxTokens,
    localOnnxMinConfidence: r.localOnnxMinConfidence,
  };
}

function isRouteFormDirty(form: RouteFormState, original: AiTaskRouteDto): boolean {
  return (
    form.enabled !== original.enabled ||
    (form.providerId || null) !== (original.providerId || null) ||
    form.modelName.trim() !== original.modelName.trim() ||
    (form.fallbackProviderId || null) !== (original.fallbackProviderId || null) ||
    form.fallbackModelName.trim() !== original.fallbackModelName.trim() ||
    yuanInputToFen(form.dailyBudgetYuan) !== original.dailyBudgetFen ||
    yuanInputToFen(form.inputPriceYuan) !== original.inputPricePer1mFen ||
    yuanInputToFen(form.outputPriceYuan) !== original.outputPricePer1mFen ||
    Math.abs(form.temperature - original.temperature) > 1e-4 ||
    form.maxTokens !== original.maxTokens ||
    form.localOnnxMinConfidence !== original.localOnnxMinConfidence
  );
}

export const AiGatewayView: React.FC<AiGatewayViewProps> = ({
  token,
  apiBase = '',
  refreshSignal = 0,
  onNotify,
  onUnauthorized,
}) => {
  const [activeTab, setActiveTab] = useState<'models' | 'usage'>('models');
  const [config, setConfig] = useState<AiConfigResponse | null>(null);
  const [usage, setUsage] = useState<AiUsageResponse | null>(null);
  const [days, setDays] = useState<number>(7);
  const [loading, setLoading] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Provider drawer & actions
  const [providerDrawerOpen, setProviderDrawerOpen] = useState(false);
  const [providerForm, setProviderForm] = useState<ProviderFormState>(EMPTY_PROVIDER_FORM);
  const [showApiKey, setShowApiKey] = useState(false);
  const [savingProvider, setSavingProvider] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestAiProviderResponse>>({});
  const [deleteTarget, setDeleteTarget] = useState<AiProviderDto | null>(null);
  const [deletingProvider, setDeletingProvider] = useState(false);

  // Route drawer & quick toggle
  const [editingRouteKey, setEditingRouteKey] = useState<string | null>(null);
  const [routeForm, setRouteForm] = useState<RouteFormState | null>(null);
  const [savingRouteKey, setSavingRouteKey] = useState<string | null>(null);

  // Usage log filter (backed by server-side query)
  const [logFilter, setLogFilter] = useState<'all' | 'error' | 'cloud' | 'local'>('all');
  const [logTaskFilter, setLogTaskFilter] = useState<string>('all');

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
      const usageFilters = {
        status: logFilter === 'error' ? ('error' as const) : ('all' as const),
        engine:
          logFilter === 'cloud'
            ? ('cloud' as const)
            : logFilter === 'local'
            ? ('local' as const)
            : ('all' as const),
        taskKey: logTaskFilter !== 'all' ? logTaskFilter : undefined,
        limit: logFilter === 'error' ? 200 : 100,
      };
      const [cfg, usg] = await Promise.all([
        fetchAiConfig(token, apiBase, onUnauthorized),
        fetchAiUsage(token, days, apiBase, onUnauthorized, usageFilters),
      ]);
      setConfig(cfg);
      setUsage(usg);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '加载 AI 网关配置失败');
    } finally {
      setLoading(false);
    }
  }, [token, apiBase, days, logFilter, logTaskFilter, notify, onUnauthorized]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshSignal]);

  const providersById = useMemo(() => {
    const map = new Map<string, AiProviderDto>();
    for (const p of config?.providers ?? []) {
      map.set(p.id, p);
    }
    return map;
  }, [config?.providers]);

  const providerUsageMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const r of config?.routes ?? []) {
      if (r.providerId) {
        const list = map.get(r.providerId) ?? [];
        if (!list.includes(r.displayName)) list.push(r.displayName);
        map.set(r.providerId, list);
      }
      if (r.fallbackProviderId) {
        const list = map.get(r.fallbackProviderId) ?? [];
        const label = `${r.displayName}（备用）`;
        if (!list.includes(label)) list.push(label);
        map.set(r.fallbackProviderId, list);
      }
    }
    return map;
  }, [config?.routes]);

  const routeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of config?.routes ?? []) {
      map.set(r.taskKey, r.displayName);
    }
    return map;
  }, [config?.routes]);

  const routeByKeyMap = useMemo(() => {
    const map = new Map<string, AiTaskRouteDto>();
    for (const r of config?.routes ?? []) {
      map.set(r.taskKey, r);
    }
    return map;
  }, [config?.routes]);

  const openCreateProvider = (preset?: ProviderPreset) => {
    setShowApiKey(false);
    setProviderForm({
      ...EMPTY_PROVIDER_FORM,
      mode: 'create',
      id: preset?.id ?? '',
      name: preset?.name ?? '',
      baseUrl: preset?.baseUrl ?? '',
    });
    setProviderDrawerOpen(true);
  };

  const openEditProvider = (p: AiProviderDto) => {
    setShowApiKey(false);
    setProviderForm({
      mode: 'edit',
      id: p.id,
      name: p.name,
      baseUrl: p.baseUrl,
      apiKey: '',
      hasExistingKey: p.hasApiKey,
      apiKeyHint: p.apiKeyHint,
      timeoutSec: p.timeoutSec,
      enabled: p.enabled,
    });
    setProviderDrawerOpen(true);
  };

  const handleSaveProvider = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const name = providerForm.name.trim();
    const baseUrl = providerForm.baseUrl.trim();
    if (!name || !baseUrl) {
      notify('err', '请填写显示名称与 Base URL');
      return;
    }
    if (!/^https?:\/\//i.test(baseUrl)) {
      notify('err', 'Base URL 必须以 https:// 或 http:// 开头');
      return;
    }
    const existingIds = new Set((config?.providers ?? []).map((p) => p.id.toLowerCase()));
    const id =
      providerForm.mode === 'edit'
        ? providerForm.id.trim().toLowerCase()
        : generateProviderId(providerForm.id, baseUrl, existingIds);
    setSavingProvider(true);
    try {
      await upsertAiProvider(
        token,
        id,
        {
          name,
          baseUrl,
          apiKey: providerForm.apiKey.trim() || undefined,
          timeoutSec: Math.min(45, Math.max(5, Math.round(Number(providerForm.timeoutSec) || 20))),
          enabled: providerForm.enabled,
        },
        apiBase,
        onUnauthorized
      );
      notify('ok', `供应商「${name}」已保存`);
      setProviderDrawerOpen(false);
      await loadAll();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '保存供应商失败');
    } finally {
      setSavingProvider(false);
    }
  };

  const handleConfirmDeleteProvider = async () => {
    if (!deleteTarget) return;
    setDeletingProvider(true);
    try {
      await deleteAiProvider(token, deleteTarget.id, apiBase, onUnauthorized);
      notify('ok', `已删除供应商「${deleteTarget.name}」`);
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '删除供应商失败');
    } finally {
      setDeletingProvider(false);
    }
  };

  const handleTestProvider = async (p: AiProviderDto) => {
    setTestingId(p.id);
    try {
      const res = await testAiProvider(token, p.id, apiBase, onUnauthorized);
      setTestResults((prev) => ({ ...prev, [p.id]: res }));
      notify(
        res.ok ? 'ok' : 'err',
        `${p.name}: ${res.message}（HTTP ${res.httpStatus} · ${res.latencyMs}ms）`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '连通性测试失败');
    } finally {
      setTestingId(null);
    }
  };

  const openRouteDrawer = (r: AiTaskRouteDto) => {
    setEditingRouteKey(r.taskKey);
    setRouteForm(routeDtoToForm(r));
  };

  const handleQuickToggleRoute = async (r: AiTaskRouteDto) => {
    setSavingRouteKey(r.taskKey);
    try {
      await updateAiRoute(
        token,
        r.taskKey,
        { enabled: !r.enabled },
        apiBase,
        onUnauthorized
      );
      notify('ok', `场景「${r.displayName}」已${!r.enabled ? '启用' : '停用'}`);
      await loadAll();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '切换路由状态失败');
    } finally {
      setSavingRouteKey(null);
    }
  };

  const handleSaveRouteDrawer = async () => {
    if (!routeForm || !editingRouteKey) return;
    if (routeForm.providerId && !routeForm.modelName.trim()) {
      notify('err', '已选择主供应商时，请填写或点选主模型名');
      return;
    }
    if (routeForm.fallbackProviderId && !routeForm.fallbackModelName.trim()) {
      notify('err', '已选择备用供应商时，请填写或点选备用模型名');
      return;
    }
    setSavingRouteKey(editingRouteKey);
    try {
      await updateAiRoute(
        token,
        editingRouteKey,
        {
          providerId: routeForm.providerId || null,
          modelName: routeForm.modelName.trim(),
          fallbackProviderId: routeForm.fallbackProviderId || null,
          fallbackModelName: routeForm.fallbackModelName.trim(),
          temperature: Math.min(2, Math.max(0, Number(routeForm.temperature) || 0)),
          maxTokens: Math.min(4096, Math.max(64, Math.round(Number(routeForm.maxTokens) || 512))),
          inputPricePer1mFen: yuanInputToFen(routeForm.inputPriceYuan),
          outputPricePer1mFen: yuanInputToFen(routeForm.outputPriceYuan),
          dailyBudgetFen: yuanInputToFen(routeForm.dailyBudgetYuan),
          localOnnxMinConfidence: Math.min(
            99,
            Math.max(50, Math.round(Number(routeForm.localOnnxMinConfidence) || 85))
          ),
          enabled: routeForm.enabled,
        },
        apiBase,
        onUnauthorized
      );
      notify('ok', `场景「${routeForm.displayName}」模型配置已热更新生效`);
      setEditingRouteKey(null);
      setRouteForm(null);
      await loadAll();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : '保存路由配置失败');
    } finally {
      setSavingRouteKey(null);
    }
  };

  const editingOriginalRoute = useMemo(
    () => (editingRouteKey ? config?.routes.find((r) => r.taskKey === editingRouteKey) ?? null : null),
    [config?.routes, editingRouteKey]
  );

  const routeDirty = useMemo(
    () => Boolean(routeForm && editingOriginalRoute && isRouteFormDirty(routeForm, editingOriginalRoute)),
    [routeForm, editingOriginalRoute]
  );

  const filteredLogs = useMemo(() => {
    let logs = usage?.recentLogs ?? [];
    if (logTaskFilter !== 'all') logs = logs.filter((l) => l.taskKey === logTaskFilter);
    if (logFilter === 'error') return logs.filter((l) => l.status !== 'ok');
    if (logFilter === 'cloud') return logs.filter((l) => l.engineUsed !== 'local_onnx');
    if (logFilter === 'local') return logs.filter((l) => l.engineUsed === 'local_onnx');
    return logs;
  }, [usage?.recentLogs, logFilter, logTaskFilter]);

  const handleExportLogsCsv = () => {
    const csvCell = (val: unknown): string => {
      const s = String(val ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      '时间',
      '场景',
      'taskKey',
      '用户ID',
      '引擎',
      '供应商',
      '模型',
      '输入Tokens',
      '输出Tokens',
      '总Tokens',
      '费用(元)',
      '耗时(ms)',
      '状态',
      '错误码',
    ];
    const rows = filteredLogs.map((log) => [
      new Date(log.createdAt).toISOString(),
      routeNameMap.get(log.taskKey) || log.taskKey,
      log.taskKey,
      log.userId || '',
      log.engineUsed,
      log.providerId || '',
      log.modelName || '',
      log.promptTokens,
      log.completionTokens,
      log.totalTokens,
      (log.costFen / 100).toFixed(4),
      log.latencyMs,
      log.status,
      log.errorCode || '',
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-usage-logs-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('ok', `已导出 ${filteredLogs.length} 条 AI 调用明细 CSV`);
  };

  const maxDailyCalls = useMemo(() => {
    const rows = usage?.byDay ?? [];
    return Math.max(1, ...rows.map((d) => d.localCalls + d.cloudCalls));
  }, [usage?.byDay]);

  const summary = usage?.summary;

  const getRouteHealth = (r: AiTaskRouteDto) => {
    if (!r.enabled) {
      return {
        tone: 'muted' as const,
        label: '已停用',
        detail: '该场景当前不对外提供云端 AI 调用',
      };
    }
    if (!r.providerId) {
      if (r.taskKey === 'vision_fallback' && config?.envVisionFallbackConfigured) {
        return {
          tone: 'info' as const,
          label: '环境变量兜底',
          detail: '未绑定数据库供应商，当前沿用 XQS_VISION_API_KEY',
        };
      }
      return {
        tone: 'warn' as const,
        label: '未绑供应商',
        detail: '请点击「配置模型」选择主供应商与模型',
      };
    }
    const provider = providersById.get(r.providerId);
    if (!provider) {
      return { tone: 'warn' as const, label: '供应商失效', detail: '原供应商已删除，请重新绑定' };
    }
    if (!provider.enabled) {
      return { tone: 'warn' as const, label: '供应商已停用', detail: `「${provider.name}」当前处于停用状态` };
    }
    if (!provider.hasApiKey) {
      return { tone: 'warn' as const, label: '缺少 API Key', detail: `请先为「${provider.name}」填写密钥` };
    }
    if (!r.modelName.trim()) {
      return { tone: 'warn' as const, label: '未填模型名', detail: '请填写主模型 ID' };
    }
    return {
      tone: 'ok' as const,
      label: '运行中',
      detail: `${provider.name} · ${r.modelName}`,
    };
  };

  return (
    <div className="space-y-5">
      {/* 顶部标题、运行态徽标与全局操作 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--xq-text-primary)] flex items-center gap-2">
            <Cpu className="h-5 w-5 text-[var(--xq-accent)]" />
            <span>AI 网关与用量</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--xq-text-muted)]">
            管理模型供应商、各业务场景主备路由与预算熔断，实时查看本地 ONNX 命中率与 Token 花费
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
              config?.localOnnxReady
                ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                : 'border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                config?.localOnnxReady ? 'bg-[var(--xq-jade)]' : 'bg-[var(--xq-amber)]'
              }`}
            />
            本地 ONNX：
            {config?.localOnnxReady
              ? `已就绪（并发 ${config.localOnnxConcurrency}）`
              : config?.localOnnxCompiled
                ? '待挂载模型'
                : '未启用'}
          </span>

          <div className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-0.5">
            {[
              { v: 1, label: '24h' },
              { v: 7, label: '7天' },
              { v: 30, label: '30天' },
            ].map((opt) => (
              <button
                key={opt.v}
                type="button"
                onClick={() => setDays(opt.v)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  days === opt.v
                    ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                    : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? '刷新中' : '刷新'}</span>
          </button>
        </div>
      </div>

      {/* 顶部反馈横幅 */}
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
            className="opacity-70 hover:opacity-100"
            aria-label="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 核心指标条 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-3.5">
          <div className="text-xs text-[var(--xq-text-muted)]">总调用（近 {days === 1 ? '24h' : `${days}天`}）</div>
          <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--xq-text-primary)]">
            {(summary?.totalCalls ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[var(--xq-text-muted)] font-mono-num">
            本地 {(summary?.localOnnxCalls ?? 0).toLocaleString()} · 云端 {(summary?.cloudCalls ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-3.5">
          <div className="text-xs text-[var(--xq-text-muted)]">本地 ONNX 0 成本命中率</div>
          <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--xq-jade)]">
            {summary?.localOnnxHitRatePct ?? 0}%
          </div>
          <div className="mt-1 text-[11px] text-[var(--xq-text-muted)] font-mono-num">
            平均耗时 {summary?.avgLatencyMs ?? 0} ms
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-3.5">
          <div className="text-xs text-[var(--xq-text-muted)]">云端 Token 消耗</div>
          <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--xq-text-primary)]">
            {(summary?.totalTokens ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[var(--xq-text-muted)] font-mono-num">
            入 {(summary?.promptTokens ?? 0).toLocaleString()} / 出 {(summary?.completionTokens ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-3.5">
          <div className="text-xs text-[var(--xq-text-muted)]">估算云端花费</div>
          <div className="mt-1 font-mono-num text-2xl font-semibold text-[var(--xq-accent)]">
            ¥{(summary?.totalCostYuan ?? 0).toFixed(4)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--xq-text-muted)]">按各场景配置单价实时核算</div>
        </div>
      </div>

      {/* 子视图切换栏 */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--xq-border)]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('models')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[13px] font-medium transition-colors ${
              activeTab === 'models'
                ? 'border-[var(--xq-accent)] text-[var(--xq-accent)]'
                : 'border-transparent text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>模型与路由配置</span>
            <span className="rounded-full bg-[var(--xq-bg-elevated)] px-1.5 py-0.5 font-mono-num text-[11px] text-[var(--xq-text-secondary)]">
              {(config?.routes.length ?? 0)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('usage')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[13px] font-medium transition-colors ${
              activeTab === 'usage'
                ? 'border-[var(--xq-accent)] text-[var(--xq-accent)]'
                : 'border-transparent text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>用量分析与调用日志</span>
            <span className="rounded-full bg-[var(--xq-bg-elevated)] px-1.5 py-0.5 font-mono-num text-[11px] text-[var(--xq-text-secondary)]">
              {usage?.recentLogs.length ?? 0}
            </span>
          </button>
        </div>
      </div>

      {activeTab === 'models' ? (
        <div className="space-y-6">
          {/* 1. 业务场景模型路由（核心配置区） */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--xq-text-primary)] flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-[var(--xq-accent)]" />
                  <span>业务场景模型路由</span>
                </h3>
                <p className="mt-0.5 text-xs text-[var(--xq-text-muted)]">
                  为每个业务场景绑定主备模型与日预算，点击「配置模型」在右侧抽屉中一站式调整，保存即热生效
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              {(config?.routes ?? []).map((r) => {
                const health = getRouteHealth(r);
                const primaryProvider = r.providerId ? providersById.get(r.providerId) : null;
                const fallbackProvider = r.fallbackProviderId
                  ? providersById.get(r.fallbackProviderId)
                  : null;
                const isVision = r.taskKey === 'vision_fallback';
                const taskMeta = TASK_META[r.taskKey];

                const badgeCls =
                  health.tone === 'ok'
                    ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                    : health.tone === 'info'
                      ? 'border-[var(--xq-celadon)]/35 bg-[var(--xq-celadon-soft)] text-[var(--xq-celadon)]'
                      : health.tone === 'warn'
                        ? 'border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
                        : 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]';

                return (
                  <div
                    key={r.taskKey}
                    className={`flex flex-col justify-between rounded-xl border bg-[var(--xq-bg-surface)] p-4 transition-colors ${
                      editingRouteKey === r.taskKey
                        ? 'border-[var(--xq-accent)] ring-1 ring-[var(--xq-accent)]/30'
                        : 'border-[var(--xq-border)] hover:border-[var(--xq-border-strong)]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="text-[14px] font-semibold text-[var(--xq-text-primary)] truncate">
                              {r.displayName}
                            </h4>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeCls}`}
                            >
                              {health.label}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <code className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                              {r.taskKey}
                            </code>
                          </div>
                        </div>

                        <label className="inline-flex items-center gap-1.5 text-xs text-[var(--xq-text-secondary)] shrink-0 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 accent-[var(--xq-accent-bg)] cursor-pointer"
                            checked={r.enabled}
                            disabled={savingRouteKey === r.taskKey}
                            onChange={() => void handleQuickToggleRoute(r)}
                          />
                          <span>{r.enabled ? '已启用' : '停用'}</span>
                        </label>
                      </div>

                      {taskMeta?.subtitle && (
                        <p className="text-[11px] leading-relaxed text-[var(--xq-text-muted)]">
                          {taskMeta.subtitle}
                        </p>
                      )}

                      {taskMeta && !taskMeta.wired && taskMeta.wiredNote && (
                        <div className="flex items-start gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] px-2.5 py-1.5 text-[11px] text-[var(--xq-text-muted)]">
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--xq-celadon)]" />
                          <span>{taskMeta.wiredNote}</span>
                        </div>
                      )}

                      {/* 主备模型摘要 */}
                      <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/70 p-2.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--xq-text-muted)] shrink-0">主模型</span>
                          <span className="font-mono-num font-medium text-[var(--xq-text-primary)] truncate text-right">
                            {primaryProvider ? `${primaryProvider.name} · ` : ''}
                            {r.modelName || '未设置'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--xq-text-muted)] shrink-0">备用兜底</span>
                          <span className="font-mono-num text-[var(--xq-text-secondary)] truncate text-right">
                            {fallbackProvider
                              ? `${fallbackProvider.name} · ${r.fallbackModelName || '未填模型'}`
                              : '未配置'}
                          </span>
                        </div>
                        <div className="border-t border-[var(--xq-border)] pt-2 flex items-center justify-between gap-2">
                          <span className="text-[var(--xq-text-muted)]">日预算</span>
                          <span className="font-mono-num font-medium text-[var(--xq-text-primary)]">
                            {formatBudgetYuan(r.dailyBudgetFen)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--xq-text-muted)]">参考单价</span>
                          <span className="font-mono-num text-[11px] text-[var(--xq-text-secondary)]">
                            {formatPricePer1m(r.inputPricePer1mFen, r.outputPricePer1mFen)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--xq-text-muted)]">
                            {isVision ? 'ONNX 置信度阈值' : '生成参数'}
                          </span>
                          <span className="font-mono-num text-[11px] text-[var(--xq-text-secondary)]">
                            {isVision
                              ? `>= ${r.localOnnxMinConfidence}% 本地直出`
                              : `T=${r.temperature} · Max ${r.maxTokens}`}
                          </span>
                        </div>
                      </div>

                      {health.tone === 'warn' && (
                        <div className="flex items-start gap-1.5 rounded-lg border border-[var(--xq-amber)]/30 bg-[var(--xq-amber-soft)] px-2.5 py-1.5 text-[11px] text-[var(--xq-amber)]">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{health.detail}</span>
                        </div>
                      )}
                    </div>

                    <div className="mt-3.5 pt-3 border-t border-[var(--xq-border)] flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => openRouteDrawer(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>配置模型</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. 模型供应商池 */}
          <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--xq-text-primary)] flex items-center gap-1.5">
                  <Server className="h-4 w-4 text-[var(--xq-accent)]" />
                  <span>模型供应商池</span>
                  <span className="rounded-full bg-[var(--xq-bg-elevated)] px-2 py-0.5 font-mono-num text-[11px] text-[var(--xq-text-secondary)]">
                    {config?.providers.length ?? 0}
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-[var(--xq-text-muted)]">
                  所有 API Key 均在服务端加密落库；支持一键测通，供上方业务场景路由复用
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateProvider()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>添加供应商</span>
              </button>
            </div>

            {(config?.providers.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)]/50 p-5 text-center space-y-3">
                <p className="text-xs text-[var(--xq-text-secondary)]">
                  尚未配置数据库供应商。点击下方常用模板快速添加（
                  {config?.envVisionFallbackConfigured
                    ? '当前已检测到 XQS_VISION_API_KEY 环境变量兜底'
                    : '添加后即可在上方场景中绑定使用'}
                  ）
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {PROVIDER_PRESETS.slice(0, 4).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => openCreateProvider(preset)}
                      className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-accent)] transition-colors"
                    >
                      + {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {(config?.providers ?? []).map((p) => {
                  const boundTasks = providerUsageMap.get(p.id) ?? [];
                  const testRes = testResults[p.id];
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-semibold text-[var(--xq-text-primary)] truncate">
                              {p.name}
                            </span>
                            {!p.enabled && (
                              <span className="rounded-full border border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--xq-amber)]">
                                已停用
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-1 font-mono-num text-[11px] text-[var(--xq-text-muted)] truncate"
                            title={p.baseUrl}
                          >
                            {p.baseUrl}
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono-num text-[11px] shrink-0 ${
                            p.hasApiKey
                              ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                              : 'border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                          }`}
                        >
                          <KeyRound className="h-3 w-3" />
                          <span>{p.hasApiKey ? p.apiKeyHint || '已配置' : '未配密钥'}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--xq-text-muted)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num">超时 {p.timeoutSec}s</span>
                          <span>·</span>
                          <span>
                            {boundTasks.length > 0
                              ? `绑定：${boundTasks.join('、')}`
                              : '暂未被场景绑定'}
                          </span>
                        </div>
                      </div>

                      {testRes && (
                        <div
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                            testRes.ok
                              ? 'border-[var(--xq-jade)]/30 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                              : 'border-[var(--xq-crimson)]/30 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                          }`}
                        >
                          {testRes.ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate">
                            {testRes.message}（HTTP {testRes.httpStatus} · {testRes.latencyMs}ms）
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--xq-border)] text-xs">
                        <button
                          type="button"
                          disabled={testingId === p.id}
                          onClick={() => void handleTestProvider(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-celadon)] hover:border-[var(--xq-celadon)]/50 transition-colors disabled:opacity-50"
                        >
                          <PlugZap className="h-3.5 w-3.5" />
                          <span>{testingId === p.id ? '测试中…' : '测通'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProvider(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-accent)] transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>编辑</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-crimson)] hover:border-[var(--xq-crimson)]/50 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>删除</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 按场景汇总 & 按日趋势 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
                按业务场景分布（近 {days === 1 ? '24h' : `${days} 天`}）
              </h3>
              {(usage?.byTask.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--xq-text-muted)]">
                  该时间段内暂无调用数据
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[var(--xq-border)]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                        <th className="px-3 py-2 font-medium">场景</th>
                        <th className="px-3 py-2 font-medium text-right">总调用 / 本地</th>
                        <th className="px-3 py-2 font-medium text-right">均耗 / 异常</th>
                        <th className="px-3 py-2 font-medium text-right">Tokens</th>
                        <th className="px-3 py-2 font-medium text-right">花费 / 日预算</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--xq-border)]">
                      {(usage?.byTask ?? []).map((row) => {
                        const routeCfg = routeByKeyMap.get(row.taskKey);
                        const errCalls = row.errorCalls ?? 0;
                        return (
                          <tr key={row.taskKey} className="hover:bg-[var(--xq-bg-elevated)]/40">
                            <td className="px-3 py-2">
                              <div className="font-medium text-[var(--xq-text-primary)]">
                                {routeNameMap.get(row.taskKey) || row.taskKey}
                              </div>
                              <div className="font-mono-num text-[10px] text-[var(--xq-text-muted)]">
                                {row.taskKey}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num text-[var(--xq-text-primary)]">
                              {row.calls.toLocaleString()}
                              <span className="text-[var(--xq-jade)]"> / {row.localCalls}</span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num">
                              <span className="text-[var(--xq-text-secondary)]">
                                {row.avgLatencyMs ?? 0}ms
                              </span>
                              <span
                                className={
                                  errCalls > 0
                                    ? 'ml-1.5 font-medium text-[var(--xq-crimson)]'
                                    : 'ml-1.5 text-[var(--xq-text-muted)]'
                                }
                              >
                                / {errCalls}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num text-[var(--xq-text-secondary)]">
                              {row.totalTokens.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-num">
                              <span className="font-medium text-[var(--xq-accent)]">
                                ¥{row.costYuan.toFixed(4)}
                              </span>
                              {routeCfg && routeCfg.dailyBudgetFen > 0 && (
                                <div className="text-[10px] text-[var(--xq-text-muted)]">
                                  上限 {formatBudgetYuan(routeCfg.dailyBudgetFen)}/日
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
                  每日调用趋势
                </h3>
                <div className="flex items-center gap-3 text-[11px] text-[var(--xq-text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-[var(--xq-jade)]" />
                    本地 ONNX
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-[var(--xq-celadon)]" />
                    云端模型
                  </span>
                </div>
              </div>
              {(usage?.byDay.length ?? 0) === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--xq-text-muted)]">
                  该时间段内暂无按日统计数据
                </div>
              ) : (
                <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                  {(usage?.byDay ?? []).map((d) => {
                    const total = d.localCalls + d.cloudCalls;
                    const localPct = Math.round((d.localCalls / maxDailyCalls) * 100);
                    const cloudPct = Math.round((d.cloudCalls / maxDailyCalls) * 100);
                    return (
                      <div key={d.date} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between font-mono-num text-[11px]">
                          <span className="text-[var(--xq-text-secondary)]">{d.date}</span>
                          <span className="text-[var(--xq-text-muted)]">
                            {total} 次 · ¥{d.costYuan.toFixed(4)}
                          </span>
                        </div>
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--xq-bg-elevated)]">
                          {d.localCalls > 0 && (
                            <div
                              className="h-full bg-[var(--xq-jade)]"
                              style={{ width: `${Math.max(2, localPct)}%` }}
                              title={`本地 ONNX：${d.localCalls} 次`}
                            />
                          )}
                          {d.cloudCalls > 0 && (
                            <div
                              className="h-full bg-[var(--xq-celadon)]"
                              style={{ width: `${Math.max(2, cloudPct)}%` }}
                              title={`云端调用：${d.cloudCalls} 次`}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* 调用明细（服务端按时间窗与条件筛选） */}
          <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
                调用明细（近 {days === 1 ? '24h' : `${days} 天`} · 最多 {logFilter === 'error' ? 200 : 100} 条）
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="按场景筛选调用日志"
                  value={logTaskFilter}
                  onChange={(e) => setLogTaskFilter(e.target.value)}
                  className="min-h-[30px] rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2 text-xs text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                >
                  <option value="all">全部场景</option>
                  {(config?.routes ?? []).map((r) => (
                    <option key={r.taskKey} value={r.taskKey}>
                      {r.displayName}
                    </option>
                  ))}
                </select>
                <div className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 text-xs">
                {[
                  { id: 'all' as const, label: '全部' },
                  { id: 'error' as const, label: '仅异常' },
                  { id: 'cloud' as const, label: '云端' },
                  { id: 'local' as const, label: '本地 ONNX' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLogFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      logFilter === f.id
                        ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] shadow-xs'
                        : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                </div>
                <button
                  type="button"
                  onClick={handleExportLogsCsv}
                  disabled={filteredLogs.length === 0}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 text-xs font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>导出 CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[var(--xq-border)]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                    <th className="px-3 py-2.5 font-medium">时间</th>
                    <th className="px-3 py-2.5 font-medium">场景</th>
                    <th className="px-3 py-2.5 font-medium">引擎 / 模型</th>
                    <th className="px-3 py-2.5 font-medium text-right">Tokens</th>
                    <th className="px-3 py-2.5 font-medium text-right">费用</th>
                    <th className="px-3 py-2.5 font-medium text-right">耗时</th>
                    <th className="px-3 py-2.5 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                      <td className="px-3 py-2 font-mono-num text-[var(--xq-text-muted)] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-[var(--xq-text-primary)]">
                        <div>{routeNameMap.get(log.taskKey) || log.taskKey}</div>
                        {log.userId && (
                          <div
                            title={log.userId}
                            className="font-mono-num text-[10px] text-[var(--xq-text-muted)]"
                          >
                            {log.userId.slice(0, 8)}…
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`mr-1.5 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            log.engineUsed === 'local_onnx'
                              ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                              : 'border-[var(--xq-celadon)]/35 bg-[var(--xq-celadon-soft)] text-[var(--xq-celadon)]'
                          }`}
                        >
                          {log.engineUsed === 'local_onnx' ? '本地 ONNX' : log.providerId || log.engineUsed}
                        </span>
                        <span className="font-mono-num text-[var(--xq-text-secondary)]">
                          {log.modelName || '-'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-[var(--xq-text-primary)]">
                        {log.totalTokens.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-[var(--xq-text-primary)]">
                        ¥{(log.costFen / 100).toFixed(4)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num text-[var(--xq-text-secondary)]">
                        {log.latencyMs}ms
                      </td>
                      <td className="px-3 py-2">
                        {log.status === 'ok' ? (
                          <span className="font-medium text-[var(--xq-jade)]">正常</span>
                        ) : (
                          <span className="font-medium text-[var(--xq-crimson)]">
                            {log.errorCode || log.status}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredLogs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-[var(--xq-text-muted)]">
                        当前筛选条件下暂无 AI 调用记录
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 右侧抽屉：添加 / 编辑供应商 */}
      <ResponsiveDrawer
        open={providerDrawerOpen}
        onClose={() => !savingProvider && setProviderDrawerOpen(false)}
        title={providerForm.mode === 'create' ? '添加模型供应商' : `编辑供应商 · ${providerForm.name}`}
        subtitle={
          providerForm.mode === 'edit'
            ? '显示名称、接口地址与密钥均可随时修改'
            : '支持任何 OpenAI 兼容接口，系统会自动分配唯一标识'
        }
        widthClass="md:w-[500px]"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={savingProvider}
              onClick={() => setProviderDrawerOpen(false)}
              className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="button"
              disabled={savingProvider}
              onClick={() => void handleSaveProvider()}
              className="rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
            >
              {savingProvider ? '保存中…' : '保存供应商'}
            </button>
          </div>
        }
      >
        <form onSubmit={handleSaveProvider} className="space-y-4">
          {providerForm.mode === 'create' && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--xq-text-secondary)] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--xq-accent)]" />
                <span>常用平台一键填充</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PROVIDER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setProviderForm((prev) => ({
                        ...prev,
                        id: preset.id,
                        name: preset.name,
                        baseUrl: preset.baseUrl,
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                      providerForm.id === preset.id
                        ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-medium'
                        : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)]'
                    }`}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[var(--xq-text-secondary)]">
              显示名称 <span className="text-[var(--xq-crimson)]">*</span>
            </span>
            <input
              className={INPUT_CLS}
              placeholder="如 阿里云百炼（拍照识谱）"
              value={providerForm.name}
              onChange={(e) => setProviderForm((p) => ({ ...p, name: e.target.value }))}
            />
            <span className="block text-[11px] text-[var(--xq-text-muted)]">
              仅用于后台辨识，可随时修改；同一平台可添加多个不同账号
            </span>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[var(--xq-text-secondary)]">
              Base URL（OpenAI 兼容接口地址） <span className="text-[var(--xq-crimson)]">*</span>
            </span>
            <input
              className={`${INPUT_CLS} font-mono-num`}
              placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
              value={providerForm.baseUrl}
              onChange={(e) => setProviderForm((p) => ({ ...p, baseUrl: e.target.value }))}
            />
          </label>

          <label className="space-y-1.5 block">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--xq-text-secondary)]">API Key</span>
              {providerForm.hasExistingKey && (
                <span className="font-mono-num text-[11px] text-[var(--xq-jade)]">
                  当前已加密保存：{providerForm.apiKeyHint || '已配置'}
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                className={`${INPUT_CLS} font-mono-num pr-9`}
                placeholder={
                  providerForm.hasExistingKey
                    ? '留空则保持当前已加密密钥不变'
                    : 'sk-...'
                }
                value={providerForm.apiKey}
                onChange={(e) => setProviderForm((p) => ({ ...p, apiKey: e.target.value }))}
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={showApiKey ? '隐藏密钥' : '显示密钥'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-end">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[var(--xq-text-secondary)]">
                请求超时（5–45 秒）
              </span>
              <input
                type="number"
                min={5}
                max={45}
                className={`${INPUT_CLS} font-mono-num`}
                value={providerForm.timeoutSec}
                onChange={(e) =>
                  setProviderForm((p) => ({ ...p, timeoutSec: Number(e.target.value) }))
                }
              />
            </label>

            <label className="flex items-center gap-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-xs text-[var(--xq-text-primary)] cursor-pointer select-none">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--xq-accent-bg)]"
                checked={providerForm.enabled}
                onChange={(e) => setProviderForm((p) => ({ ...p, enabled: e.target.checked }))}
              />
              <span>启用该供应商</span>
            </label>
          </div>
        </form>
      </ResponsiveDrawer>

      {/* 右侧抽屉：配置业务场景模型路由 */}
      <ResponsiveDrawer
        open={Boolean(editingRouteKey && routeForm)}
        onClose={() => {
          if (savingRouteKey) return;
          setEditingRouteKey(null);
          setRouteForm(null);
        }}
        title={routeForm ? `配置模型 · ${routeForm.displayName}` : '配置模型'}
        subtitle={routeForm ? `taskKey: ${routeForm.taskKey}` : undefined}
        widthClass="md:w-[560px]"
        footer={
          routeForm && editingOriginalRoute ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={!routeDirty || savingRouteKey === routeForm.taskKey}
                onClick={() => setRouteForm(routeDtoToForm(editingOriginalRoute))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>重置改动</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingRouteKey === routeForm.taskKey}
                  onClick={() => {
                    setEditingRouteKey(null);
                    setRouteForm(null);
                  }}
                  className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={!routeDirty || savingRouteKey === routeForm.taskKey}
                  onClick={() => void handleSaveRouteDrawer()}
                  className="rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-45"
                >
                  {savingRouteKey === routeForm.taskKey ? '保存中…' : '保存并热生效'}
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {routeForm && (
          <div className="space-y-5">
            {/* 场景总开关 */}
            <label className="flex items-center justify-between rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3.5 py-3 cursor-pointer select-none">
              <div>
                <div className="text-[13px] font-semibold text-[var(--xq-text-primary)]">
                  启用该业务场景
                </div>
                <div className="text-[11px] text-[var(--xq-text-muted)]">
                  关闭后该场景不再发起云端模型调用
                </div>
              </div>
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--xq-accent-bg)]"
                checked={routeForm.enabled}
                onChange={(e) =>
                  setRouteForm((prev) => (prev ? { ...prev, enabled: e.target.checked } : prev))
                }
              />
            </label>

            {/* 主模型选择 */}
            <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/35 p-3.5">
              <div className="text-xs font-semibold text-[var(--xq-text-primary)]">主模型配置</div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 block">
                  <span className="text-xs text-[var(--xq-text-muted)]">主供应商</span>
                  <select
                    className={INPUT_CLS}
                    value={routeForm.providerId}
                    onChange={(e) => {
                      const nextProviderId = e.target.value;
                      setRouteForm((prev) => (prev ? { ...prev, providerId: nextProviderId } : prev));
                    }}
                  >
                    <option value="">（未绑定 / 沿用环境变量）</option>
                    {(config?.providers ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {!p.enabled ? '（已停用）' : !p.hasApiKey ? '（未配密钥）' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs text-[var(--xq-text-muted)]">主模型 ID</span>
                  <input
                    className={`${INPUT_CLS} font-mono-num`}
                    placeholder="手输或点击下方推荐模型"
                    value={routeForm.modelName}
                    onChange={(e) =>
                      setRouteForm((prev) => (prev ? { ...prev, modelName: e.target.value } : prev))
                    }
                  />
                </label>
              </div>

              {/* 推荐模型快捷点选 */}
              {(() => {
                const selectedPrimary = routeForm.providerId
                  ? providersById.get(routeForm.providerId)
                  : null;
                const suggestions = getSuggestedModels(
                  routeForm.providerId || null,
                  routeForm.taskKey,
                  selectedPrimary?.baseUrl
                );
                if (suggestions.length === 0) return null;
                return (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-[var(--xq-text-muted)]">
                      推荐模型（点击快速填入模型名与参考单价）
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.map((m) => {
                        const active = routeForm.modelName.trim() === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setRouteForm((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      modelName: m.id,
                                      inputPriceYuan:
                                        m.inputFenPer1m !== undefined
                                          ? fenToYuanText(m.inputFenPer1m)
                                          : prev.inputPriceYuan,
                                      outputPriceYuan:
                                        m.outputFenPer1m !== undefined
                                          ? fenToYuanText(m.outputFenPer1m)
                                          : prev.outputPriceYuan,
                                    }
                                  : prev
                              )
                            }
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono-num transition-colors ${
                              active
                                ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-semibold'
                                : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)]'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 备用兜底模型 */}
            <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/20 p-3.5">
              <div>
                <div className="text-xs font-semibold text-[var(--xq-text-primary)]">
                  备用兜底模型（可选）
                </div>
                <div className="text-[11px] text-[var(--xq-text-muted)]">
                  当主模型超时、限流或返回错误时自动切换
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 block">
                  <span className="text-xs text-[var(--xq-text-muted)]">备用供应商</span>
                  <select
                    className={INPUT_CLS}
                    value={routeForm.fallbackProviderId}
                    onChange={(e) =>
                      setRouteForm((prev) =>
                        prev ? { ...prev, fallbackProviderId: e.target.value } : prev
                      )
                    }
                  >
                    <option value="">不启用备用</option>
                    {(config?.providers ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {!p.hasApiKey ? '（未配密钥）' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs text-[var(--xq-text-muted)]">备用模型 ID</span>
                  <input
                    className={`${INPUT_CLS} font-mono-num`}
                    placeholder="如 qwen-vl-plus"
                    disabled={!routeForm.fallbackProviderId}
                    value={routeForm.fallbackModelName}
                    onChange={(e) =>
                      setRouteForm((prev) =>
                        prev ? { ...prev, fallbackModelName: e.target.value } : prev
                      )
                    }
                  />
                </label>
              </div>

              {(() => {
                const selectedFallback = routeForm.fallbackProviderId
                  ? providersById.get(routeForm.fallbackProviderId)
                  : null;
                const fbSuggestions = getSuggestedModels(
                  routeForm.fallbackProviderId || null,
                  routeForm.taskKey,
                  selectedFallback?.baseUrl
                );
                if (fbSuggestions.length === 0) return null;
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {fbSuggestions.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setRouteForm((prev) =>
                            prev ? { ...prev, fallbackModelName: m.id } : prev
                          )
                        }
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-mono-num transition-colors ${
                          routeForm.fallbackModelName.trim() === m.id
                            ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-semibold'
                            : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)]'
                        }`}
                      >
                        {m.id}
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* 成本估算与日预算（按元录入，均为选填） */}
            <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/20 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--xq-text-primary)]">
                  成本估算与日预算熔断（选填 · 单位：元）
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRouteForm((prev) =>
                      prev
                        ? { ...prev, inputPriceYuan: '0', outputPriceYuan: '0', dailyBudgetYuan: '0' }
                        : prev
                    )
                  }
                  className="rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2 py-0.5 text-[11px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-accent)] transition-colors"
                >
                  套餐 / 包月（单价置 0）
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--xq-text-muted)]">
                单价仅用于后台按 Token 估算参考成本与触发日预算熔断，不涉及真实扣费；若使用厂商包月或资源包套餐，单价保持 0 即可（仍正常统计调用量与 Token）。
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1.5 block">
                  <span className="text-xs text-[var(--xq-text-muted)]">日预算上限（元，0 不限）</span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    className={`${INPUT_CLS} font-mono-num`}
                    value={routeForm.dailyBudgetYuan}
                    onChange={(e) =>
                      setRouteForm((prev) =>
                        prev ? { ...prev, dailyBudgetYuan: e.target.value } : prev
                      )
                    }
                  />
                </label>
                <label className="space-y-1.5 block">
                  <span className="text-xs text-[var(--xq-text-muted)]">输入参考单价（元 / 1M）</span>
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    className={`${INPUT_CLS} font-mono-num`}
                    value={routeForm.inputPriceYuan}
                    onChange={(e) =>
                      setRouteForm((prev) =>
                        prev ? { ...prev, inputPriceYuan: e.target.value } : prev
                      )
                    }
                  />
                </label>
                <label className="space-y-1.5 block">
                  <span className="text-xs text-[var(--xq-text-muted)]">输出参考单价（元 / 1M）</span>
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    className={`${INPUT_CLS} font-mono-num`}
                    value={routeForm.outputPriceYuan}
                    onChange={(e) =>
                      setRouteForm((prev) =>
                        prev ? { ...prev, outputPriceYuan: e.target.value } : prev
                      )
                    }
                  />
                </label>
              </div>
              {yuanInputToFen(routeForm.dailyBudgetYuan) > 0 &&
                yuanInputToFen(routeForm.inputPriceYuan) === 0 &&
                yuanInputToFen(routeForm.outputPriceYuan) === 0 && (
                  <div className="flex items-start gap-1.5 rounded-lg border border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] px-2.5 py-1.5 text-[11px] text-[var(--xq-amber)]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>当前输入/输出单价均为 0，估算费用恒为 ¥0，日预算上限不会触发熔断。</span>
                  </div>
                )}
            </div>

            {/* 推理与触发参数 */}
            <div className="space-y-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/20 p-3.5">
              <div className="text-xs font-semibold text-[var(--xq-text-primary)]">
                {routeForm.taskKey === 'vision_fallback' ? '本地 ONNX 拦截阈值' : '生成参数'}
              </div>

              {routeForm.taskKey === 'vision_fallback' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--xq-text-muted)]">
                      置信度低于该值时自动回退云端视觉模型
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--xq-accent)]">
                      {routeForm.localOnnxMinConfidence}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={99}
                    value={routeForm.localOnnxMinConfidence}
                    onChange={(e) =>
                      setRouteForm((prev) =>
                        prev ? { ...prev, localOnnxMinConfidence: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full accent-[var(--xq-accent-bg)]"
                  />
                  <div className="flex justify-between font-mono-num text-[10px] text-[var(--xq-text-muted)]">
                    <span>50%（更省钱）</span>
                    <span>85%（推荐）</span>
                    <span>99%（更偏云端）</span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1.5 block">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--xq-text-muted)]">Temperature</span>
                      <span className="font-mono-num font-medium text-[var(--xq-text-primary)]">
                        {routeForm.temperature.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.1}
                      value={routeForm.temperature}
                      onChange={(e) =>
                        setRouteForm((prev) =>
                          prev ? { ...prev, temperature: Number(e.target.value) } : prev
                        )
                      }
                      className="w-full accent-[var(--xq-accent-bg)]"
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs text-[var(--xq-text-muted)]">Max Tokens（64–4096）</span>
                    <input
                      type="number"
                      min={64}
                      max={4096}
                      step={64}
                      className={`${INPUT_CLS} font-mono-num`}
                      value={routeForm.maxTokens}
                      onChange={(e) =>
                        setRouteForm((prev) =>
                          prev ? { ...prev, maxTokens: Number(e.target.value) } : prev
                        )
                      }
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        )}
      </ResponsiveDrawer>

      {/* 删除供应商确认弹窗 */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        danger
        loading={deletingProvider}
        title={deleteTarget ? `删除供应商「${deleteTarget.name}」` : '删除供应商'}
        description="删除后该供应商的加密密钥将被清除，且不可撤销。"
        impacts={
          deleteTarget
            ? [
                `供应商 ID：${deleteTarget.id}`,
                ...(providerUsageMap.get(deleteTarget.id)?.length
                  ? [
                      `受影响场景（将自动解绑）：${providerUsageMap
                        .get(deleteTarget.id)!
                        .join('、')}`,
                    ]
                  : ['当前没有任何场景绑定此供应商']),
              ]
            : undefined
        }
        confirmLabel="确认删除"
        onCancel={() => !deletingProvider && setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteProvider}
      />
    </div>
  );
};
