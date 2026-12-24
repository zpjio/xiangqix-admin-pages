import { setStoredSessionToken } from './adminApi';

export interface AiProviderDto {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyHint: string;
  hasApiKey: boolean;
  enabled: boolean;
  timeoutSec: number;
  updatedAt: number;
}

export interface AiTaskRouteDto {
  taskKey: string;
  displayName: string;
  providerId: string | null;
  modelName: string;
  fallbackProviderId: string | null;
  fallbackModelName: string;
  temperature: number;
  maxTokens: number;
  inputPricePer1mFen: number;
  outputPricePer1mFen: number;
  dailyBudgetFen: number;
  localOnnxMinConfidence: number;
  enabled: boolean;
  updatedAt: number;
}

export interface AiConfigResponse {
  localOnnxCompiled: boolean;
  localOnnxReady: boolean;
  localOnnxConcurrency: number;
  envVisionFallbackConfigured: boolean;
  providers: AiProviderDto[];
  routes: AiTaskRouteDto[];
}

export interface UpsertAiProviderRequest {
  name: string;
  baseUrl: string;
  /** 留空或省略时保留服务端已加密保存的密钥 */
  apiKey?: string;
  enabled?: boolean;
  timeoutSec?: number;
}

export interface UpdateAiRouteRequest {
  providerId?: string | null;
  modelName?: string;
  fallbackProviderId?: string | null;
  fallbackModelName?: string;
  temperature?: number;
  maxTokens?: number;
  inputPricePer1mFen?: number;
  outputPricePer1mFen?: number;
  dailyBudgetFen?: number;
  localOnnxMinConfidence?: number;
  enabled?: boolean;
}

export interface TestAiProviderResponse {
  ok: boolean;
  httpStatus: number;
  latencyMs: number;
  message: string;
}

export interface AiUsageSummary {
  totalCalls: number;
  localOnnxCalls: number;
  cloudCalls: number;
  localOnnxHitRatePct: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  totalCostYuan: number;
  avgLatencyMs: number;
}

export interface AiUsageDayRow {
  date: string;
  localCalls: number;
  cloudCalls: number;
  totalTokens: number;
  costYuan: number;
}

export interface AiUsageTaskRow {
  taskKey: string;
  calls: number;
  localCalls: number;
  errorCalls?: number;
  totalTokens: number;
  costYuan: number;
  avgLatencyMs?: number;
}

export interface AiUsageFilters {
  status?: 'all' | 'error' | 'ok';
  taskKey?: string;
  engine?: 'all' | 'local' | 'cloud';
  limit?: number;
}

export interface AiUsageLogRow {
  id: number;
  userId: string | null;
  taskKey: string;
  engineUsed: string;
  providerId: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costFen: number;
  latencyMs: number;
  cacheHit: boolean;
  status: string;
  errorCode: string | null;
  createdAt: number;
}

export interface AiUsageResponse {
  days: number;
  summary: AiUsageSummary;
  byDay: AiUsageDayRow[];
  byTask: AiUsageTaskRow[];
  recentLogs: AiUsageLogRow[];
}

async function adminRequest<T>(
  path: string,
  token: string,
  init: RequestInit = {},
  apiBase = '',
  onUnauthorized?: (msg: string) => void
): Promise<T> {
  const res = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (res.status === 401) {
    setStoredSessionToken('');
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      detail?: string;
      message?: string;
    };
    const msg = errObj.detail || errObj.message || '会话已过期，请重新登录';
    onUnauthorized?.(msg);
    throw new Error(msg);
  }
  if (!res.ok) {
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      detail?: string;
      message?: string;
      title?: string;
    };
    throw new Error(errObj.detail || errObj.message || errObj.title || `请求失败（HTTP ${res.status}）`);
  }
  return data as T;
}

export function fetchAiConfig(
  token: string,
  apiBase = '',
  onUnauthorized?: (msg: string) => void
): Promise<AiConfigResponse> {
  return adminRequest<AiConfigResponse>(
    '/v1/admin/ai/config',
    token,
    { method: 'GET' },
    apiBase,
    onUnauthorized
  );
}

export function upsertAiProvider(
  token: string,
  id: string,
  payload: UpsertAiProviderRequest,
  apiBase = '',
  onUnauthorized?: (msg: string) => void
): Promise<AiProviderDto> {
  return adminRequest<AiProviderDto>(
    `/v1/admin/ai/providers/${encodeURIComponent(id)}`,
    token,
    { method: 'PUT', body: JSON.stringify(payload) },
    apiBase,
    onUnauthorized
  );
}

export function deleteAiProvider(
  token: string,
  id: string,
  apiBase = '',
  onUnauthorized?: (msg: string) => void
): Promise<void> {
  return adminRequest<void>(
    `/v1/admin/ai/providers/${encodeURIComponent(id)}`,
    token,
    { method: 'DELETE' },
    apiBase,
    onUnauthorized
  );
}

export function testAiProvider(
  token: string,
  id: string,
  apiBase = '',
  onUnauthorized?: (msg: string) => void
): Promise<TestAiProviderResponse> {
  return adminRequest<TestAiProviderResponse>(
    `/v1/admin/ai/providers/${encodeURIComponent(id)}/test`,
    token,
    { method: 'POST' },
    apiBase,
    onUnauthorized
  );
}

export function updateAiRoute(
  token: string,
  taskKey: string,
  payload: UpdateAiRouteRequest,
  apiBase = '',
  onUnauthorized?: (msg: string) => void
): Promise<AiTaskRouteDto> {
  return adminRequest<AiTaskRouteDto>(
    `/v1/admin/ai/routes/${encodeURIComponent(taskKey)}`,
    token,
    { method: 'PUT', body: JSON.stringify(payload) },
    apiBase,
    onUnauthorized
  );
}

export function fetchAiUsage(
  token: string,
  days = 7,
  apiBase = '',
  onUnauthorized?: (msg: string) => void,
  filters?: AiUsageFilters
): Promise<AiUsageResponse> {
  const qs = new URLSearchParams({ days: String(days) });
  if (filters?.status && filters.status !== 'all') qs.set('status', filters.status);
  if (filters?.taskKey && filters.taskKey !== 'all') qs.set('taskKey', filters.taskKey);
  if (filters?.engine && filters.engine !== 'all') qs.set('engine', filters.engine);
  if (typeof filters?.limit === 'number') qs.set('limit', String(filters.limit));
  return adminRequest<AiUsageResponse>(
    `/v1/admin/ai/usage?${qs.toString()}`,
    token,
    { method: 'GET' },
    apiBase,
    onUnauthorized
  );
}
