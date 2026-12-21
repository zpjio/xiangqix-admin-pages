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
  totalTokens: number;
  costYuan: number;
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
  apiBase = ''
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

export function fetchAiConfig(token: string, apiBase = ''): Promise<AiConfigResponse> {
  return adminRequest<AiConfigResponse>('/v1/admin/ai/config', token, { method: 'GET' }, apiBase);
}

export function upsertAiProvider(
  token: string,
  id: string,
  payload: UpsertAiProviderRequest,
  apiBase = ''
): Promise<AiProviderDto> {
  return adminRequest<AiProviderDto>(
    `/v1/admin/ai/providers/${encodeURIComponent(id)}`,
    token,
    { method: 'PUT', body: JSON.stringify(payload) },
    apiBase
  );
}

export function deleteAiProvider(token: string, id: string, apiBase = ''): Promise<void> {
  return adminRequest<void>(
    `/v1/admin/ai/providers/${encodeURIComponent(id)}`,
    token,
    { method: 'DELETE' },
    apiBase
  );
}

export function testAiProvider(
  token: string,
  id: string,
  apiBase = ''
): Promise<TestAiProviderResponse> {
  return adminRequest<TestAiProviderResponse>(
    `/v1/admin/ai/providers/${encodeURIComponent(id)}/test`,
    token,
    { method: 'POST' },
    apiBase
  );
}

export function updateAiRoute(
  token: string,
  taskKey: string,
  payload: UpdateAiRouteRequest,
  apiBase = ''
): Promise<AiTaskRouteDto> {
  return adminRequest<AiTaskRouteDto>(
    `/v1/admin/ai/routes/${encodeURIComponent(taskKey)}`,
    token,
    { method: 'PUT', body: JSON.stringify(payload) },
    apiBase
  );
}

export function fetchAiUsage(token: string, days = 7, apiBase = ''): Promise<AiUsageResponse> {
  return adminRequest<AiUsageResponse>(
    `/v1/admin/ai/usage?days=${days}`,
    token,
    { method: 'GET' },
    apiBase
  );
}
