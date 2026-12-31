import { normalizeRedeemCode, resolveDailyPuzzleForDate } from '../lib/adminLogic';
import { sha256Hex } from '../lib/format';
import type {
  AdminBillingOrder,
  AdminBillingOrdersListResponse,
  AdminBillingSku,
  AdminBroadcastPayload,
  AdminDirectMessagePayload,
  AdminMessageCampaign,
  AdminMessagesListResponse,
  AdminAdjustCreditsPayload,
  AdminAdjustCreditsResponse,
  AdminUserSummary,
  AdminUsersListResponse,
  AuditCategory,
  AuditLogEntry,
  AuditLogsListResponse,
  BatchImportTrainingPuzzlesResponse,
  BatchPreviewTrainingPuzzlesResponse,
  GauntletDiversityReport,
  PuzzleQualityReportItem,
  ReauditTrainingPuzzlesResponse,
  ContentPack,
  ContentPackGame,
  CreateBillingSkuPayload,
  CreateContentPackPayload,
  UpdateContentPackPayload,
  DailyPuzzleOverride,
  DailyPuzzleResolution,
  DownloadCategory,
  DownloadChannel,
  DownloadStats,
  GameTranslationDto,
  GenerateCodesPayload,
  GenerateCodesResponse,
  I18nCoverageResponse,
  I18nEntityType,
  ImportPackGamesResponse,
  ImportPuzzlePoolInputItem,
  ImportPuzzlePoolResponse,
  LocaleCode,
  OverviewResponse,
  PackStatus,
  PlanCode,
  PreviewPackGamesResponse,
  PuzzlePoolItem,
  BatchRedeemCodesActionPayload,
  BatchRedeemCodesActionResponse,
  RedeemCodeStatusFilter,
  RedeemCodesListResponse,
  RedeemSimulateResponse,
  RevokeRedeemCodeResponse,
  SyncEntityType,
  SyncRecordDetail,
  SyncRecordSummary,
  TranslationJobDto,
  TranslationStatus,
  TriggerTranslateRequest,
  TriggerTranslateResponse,
  UpdateBillingSkuPayload,
  UpdateDownloadChannelPayload,
  UpdatePuzzlePoolPayload,
  TrainingPuzzleItem,
  UpsertDailyPuzzlePayload,
  UpsertTrainingPuzzleInput,
  NotifyVisionFeedbackPayload,
  NotifyVisionFeedbackResponse,
  UpdateVisionFeedbackPayload,
  UserDetailResponse,
  UserStatus,
  VisionFeedbackListResponse,
} from '../types/admin';

export interface AdminApiClient {
  login(token: string): Promise<{ sessionToken: string; accessMode: string }>;
  logout(): Promise<void>;
  getOverview(): Promise<OverviewResponse>;
  getUsers(params: {
    q?: string;
    plan?: string;
    status?: string;
    sort?: string;
    limit?: number;
    offset?: number;
  }): Promise<AdminUsersListResponse>;
  getUserDetail(userId: string): Promise<UserDetailResponse>;
  updateUserStatus(userId: string, status: UserStatus): Promise<void>;
  updateUserNickname(userId: string, nickname: string): Promise<void>;
  grantEntitlement(
    userId: string,
    payload: { planCode: PlanCode; durationDays: number | null; note?: string },
  ): Promise<void>;
  adjustUserCredits(
    userId: string,
    payload: AdminAdjustCreditsPayload,
  ): Promise<AdminAdjustCreditsResponse>;
  revokeEntitlement(userId: string, entitlementId: string): Promise<void>;
  kickSession(userId: string, sessionId: string): Promise<void>;
  generateRedeemCodes(payload: GenerateCodesPayload): Promise<GenerateCodesResponse>;
  getRedeemCodes(params: {
    batch?: string;
    status?: RedeemCodeStatusFilter;
    limit?: number;
    offset?: number;
  }): Promise<RedeemCodesListResponse>;
  revokeRedeemCode(codeId: string): Promise<RevokeRedeemCodeResponse>;
  deleteRedeemCode(codeId: string): Promise<void>;
  batchActionRedeemCodes(
    payload: BatchRedeemCodesActionPayload,
  ): Promise<BatchRedeemCodesActionResponse>;
  simulateRedeem(params: {
    code: string;
    clientBearerToken?: string;
  }): Promise<RedeemSimulateResponse>;
  getSyncRecords(params: {
    userId?: string;
    q?: string;
    entityType?: string;
    includeDeleted?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ total?: number; records: SyncRecordSummary[] }>;
  getSyncRecordDetail(
    userId: string,
    entityType: SyncEntityType,
    entityId: string,
  ): Promise<SyncRecordDetail>;
  deleteSyncRecord(
    userId: string,
    entityType: SyncEntityType,
    entityId: string,
    hard: boolean,
  ): Promise<void>;
  getContentPacks(): Promise<{ packs: ContentPack[] }>;
  createContentPack(payload: CreateContentPackPayload): Promise<{ pack: ContentPack }>;
  updateContentPack(packId: string, payload: UpdateContentPackPayload): Promise<{ pack: ContentPack }>;
  updateContentPackStatus(packId: string, status: PackStatus): Promise<void>;
  deleteContentPack(packId: string): Promise<void>;
  getPackGames(packId: string): Promise<{ games: ContentPackGame[] }>;
  previewPackGames(
    packId: string,
    payload: {
      pgnText: string;
      defaultCategory?: 'modern' | 'ancient' | 'opening' | 'endgame';
      defaultTags?: string[];
    },
  ): Promise<PreviewPackGamesResponse>;
  importPackGames(
    packId: string,
    payload: {
      pgnText: string;
      defaultCategory?: 'modern' | 'ancient' | 'opening' | 'endgame';
      defaultTags?: string[];
    },
  ): Promise<ImportPackGamesResponse>;
  patchPackGame(
    packId: string,
    gameId: string,
    payload: {
      category?: 'modern' | 'ancient' | 'opening' | 'endgame';
      sortOrder?: number;
      gameDate?: string;
      result?: string;
    },
  ): Promise<{ ok: boolean; packId: string; gameId: string; category: string }>;
  upsertPackGameI18n(
    packId: string,
    gameId: string,
    locale: LocaleCode,
    payload: GameTranslationDto,
  ): Promise<{ ok: boolean; gameId: string; locale: string; status: string }>;
  deletePackGame(packId: string, gameId: string): Promise<void>;
  getPuzzlePool(): Promise<{ puzzles: PuzzlePoolItem[]; enabledCount: number; totalCount: number }>;
  importPuzzlePool(puzzles: ImportPuzzlePoolInputItem[]): Promise<ImportPuzzlePoolResponse>;
  updatePuzzlePoolItem(id: string, payload: UpdatePuzzlePoolPayload): Promise<void>;
  deletePuzzlePoolItem(id: string): Promise<void>;
  getI18nCoverage(): Promise<I18nCoverageResponse>;
  triggerI18nTranslate(
    req: TriggerTranslateRequest,
    signal?: AbortSignal,
  ): Promise<TriggerTranslateResponse>;
  getI18nJobs(limit?: number, entityType?: string): Promise<{ jobs: TranslationJobDto[] }>;
  updateI18nStatus(
    entityType: I18nEntityType | string,
    entityId: string,
    locale: LocaleCode,
    status: TranslationStatus,
  ): Promise<{ ok: boolean }>;
  getDailyPuzzles(): Promise<{ puzzles: DailyPuzzleOverride[] }>;
  upsertDailyPuzzle(payload: UpsertDailyPuzzlePayload): Promise<{ puzzle: DailyPuzzleOverride }>;
  deleteDailyPuzzle(id: string): Promise<void>;
  previewDailyPuzzleHit(date: string): Promise<DailyPuzzleResolution>;
  getTrainingPuzzles(kind?: string): Promise<{ version: number; items: TrainingPuzzleItem[] }>;
  previewTrainingPuzzles(
    items: UpsertTrainingPuzzleInput[],
  ): Promise<BatchPreviewTrainingPuzzlesResponse>;
  importTrainingPuzzles(
    items: UpsertTrainingPuzzleInput[],
  ): Promise<BatchImportTrainingPuzzlesResponse>;
  upsertTrainingPuzzle(
    item: UpsertTrainingPuzzleInput,
  ): Promise<{ item: TrainingPuzzleItem }>;
  deleteTrainingPuzzle(itemKey: string, hard?: boolean): Promise<void>;
  reauditTrainingPuzzles(params?: {
    kind?: string;
    quarantineFailed?: boolean;
  }): Promise<ReauditTrainingPuzzlesResponse>;
  getGauntletDiversityReport(): Promise<GauntletDiversityReport>;
  getPuzzleQualityReports(status?: string): Promise<{ reports: PuzzleQualityReportItem[] }>;
  resolvePuzzleQualityReport(
    reportId: string,
    action: 'resolve' | 'dismiss' | 'deactivate',
  ): Promise<{ ok: boolean; status: string; deactivated: boolean }>;
  getAuditLogs(
    params?:
      | number
      | {
          q?: string;
          category?: AuditCategory | string;
          anomaliesOnly?: boolean;
          limit?: number;
          offset?: number;
        },
  ): Promise<AuditLogsListResponse>;
  getDownloadStats(days?: number, category?: DownloadCategory): Promise<DownloadStats>;
  getBillingOrders(params?: {
    status?: string;
    channel?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }): Promise<AdminBillingOrdersListResponse>;
  getBillingSkus(): Promise<{ skus: AdminBillingSku[] }>;
  createBillingSku(payload: CreateBillingSkuPayload): Promise<{ sku: AdminBillingSku }>;
  updateBillingSku(code: string, payload: UpdateBillingSkuPayload): Promise<{ sku: AdminBillingSku }>;
  getMessageCampaigns(): Promise<AdminMessagesListResponse>;
  broadcastMessage(payload: AdminBroadcastPayload): Promise<{ campaign: AdminMessageCampaign }>;
  sendDirectMessage(payload: AdminDirectMessagePayload): Promise<{ messageId: string }>;
  toggleMessageCampaign(campaignId: string, active: boolean): Promise<void>;
  deleteMessageCampaign(campaignId: string): Promise<void>;
  getDownloadChannel(): Promise<DownloadChannel>;
  updateDownloadChannel(payload: UpdateDownloadChannelPayload): Promise<DownloadChannel>;
  getVisionFeedback(params?: {
    status?: string;
    appName?: string;
    limit?: number;
    offset?: number;
  }): Promise<VisionFeedbackListResponse>;
  updateVisionFeedback(id: string, payload: UpdateVisionFeedbackPayload): Promise<void>;
  batchUpdateVisionFeedback(payload: {
    ids: string[];
    status?: string;
    fixedInModelVersion?: string;
  }): Promise<{ ok: boolean; updatedCount: number }>;
  notifyVisionFeedback(
    payload: NotifyVisionFeedbackPayload,
  ): Promise<NotifyVisionFeedbackResponse>;
  getVisionFeedbackImageDataUrl(id: string): Promise<string>;
  exportVisionFeedbackNdjson(params?: {
    status?: string;
    appName?: string;
    limit?: number;
  }): Promise<string>;
}

const SESSION_KEY = 'xqx_admin_session_v1';

export function getStoredSessionToken(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredSessionToken(token: string): void {
  try {
    if (!token) sessionStorage.removeItem(SESSION_KEY);
    else sessionStorage.setItem(SESSION_KEY, token);
  } catch {
    // ignore storage quota errors
  }
}

const VALID_TRANSLATION_STATUSES = new Set<TranslationStatus>([
  'draft',
  'machine',
  'reviewed',
  'verified',
]);

function sanitizeTrainingPuzzleInput(item: UpsertTrainingPuzzleInput): UpsertTrainingPuzzleInput {
  if (!item.translations || typeof item.translations !== 'object') return item;
  const normalized: NonNullable<UpsertTrainingPuzzleInput['translations']> = {};
  for (const [loc, tr] of Object.entries(item.translations)) {
    if (!tr || typeof tr !== 'object') continue;
    const rawStatus =
      typeof tr.status === 'string' ? tr.status.trim().toLowerCase() : undefined;
    const mappedStatus: TranslationStatus | undefined =
      rawStatus === 'published'
        ? 'verified'
        : rawStatus && VALID_TRANSLATION_STATUSES.has(rawStatus as TranslationStatus)
          ? (rawStatus as TranslationStatus)
          : undefined;
    const nextTr = { ...tr };
    if (mappedStatus) {
      nextTr.status = mappedStatus;
    } else {
      delete nextTr.status;
    }
    normalized[loc] = nextTr;
  }
  return { ...item, translations: normalized };
}

const DAILY_PUZZLE_HIT_SOURCES = new Set<DailyPuzzleResolution['hitSource']>([
  'override',
  'pool_rotation',
  'client_fallback',
]);

function mapPublicDailyPuzzleResponse(
  date: string,
  data: Record<string, unknown>,
): DailyPuzzleResolution {
  const rawPuzzle = data.puzzle;
  if (!rawPuzzle || typeof rawPuzzle !== 'object') {
    throw new Error('响应缺少 puzzle');
  }
  const puzzle = rawPuzzle as DailyPuzzleResolution['puzzle'];
  const hitSource = data.hitSource;
  return {
    date: typeof data.date === 'string' ? data.date : date,
    hitSource:
      typeof hitSource === 'string' && DAILY_PUZZLE_HIT_SOURCES.has(hitSource as DailyPuzzleResolution['hitSource'])
        ? (hitSource as DailyPuzzleResolution['hitSource'])
        : 'pool_rotation',
    algorithmSeed: typeof data.algorithmSeed === 'string' ? data.algorithmSeed : '',
    dayIndex: typeof data.dayIndex === 'number' ? data.dayIndex : 0,
    poolSlotIndex: typeof data.poolSlotIndex === 'number' ? data.poolSlotIndex : null,
    enabledPoolSize: typeof data.enabledPoolSize === 'number' ? data.enabledPoolSize : 0,
    puzzle,
  };
}

export class LiveAdminApiClient implements AdminApiClient {
  private baseUrl: string;
  private onUnauthorized: (msg: string) => void;

  constructor(baseUrl: string, onUnauthorized: (msg: string) => void) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.onUnauthorized = onUnauthorized;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((init.headers as Record<string, string>) || {}),
    };
    const token = getStoredSessionToken();
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    if (res.status === 204) return undefined as T;
    const rawText = await res.text().catch(() => '');
    let parsedJson: unknown = undefined;
    if (rawText) {
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        // Non-JSON response (e.g., Axum 422 plain-text deserialization error)
      }
    }
    const errObj =
      parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)
        ? (parsedJson as Record<string, unknown>)
        : {};

    if (res.status === 401 && path !== '/v1/admin/login' && path !== '/v1/redeem') {
      setStoredSessionToken('');
      const msg =
        (typeof errObj.detail === 'string' && errObj.detail) || '会话已过期，请重新登录';
      this.onUnauthorized(msg);
      throw new Error(msg);
    }
    if (!res.ok) {
      const plainDetail = rawText.trim().slice(0, 300);
      const msg =
        (typeof errObj.detail === 'string' && errObj.detail) ||
        (typeof errObj.title === 'string' && errObj.title) ||
        (plainDetail
          ? `请求失败 (HTTP ${res.status}): ${plainDetail}`
          : `请求失败 (HTTP ${res.status})`);
      throw new Error(msg);
    }
    return (parsedJson ?? {}) as T;
  }

  async login(token: string) {
    const res = await this.request<{ sessionToken: string; accessMode: string }>('/v1/admin/login', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    setStoredSessionToken(res.sessionToken);
    return res;
  }

  async logout() {
    try {
      await this.request('/v1/admin/logout', { method: 'POST' });
    } finally {
      setStoredSessionToken('');
    }
  }

  getOverview() {
    return this.request<OverviewResponse>('/v1/admin/overview');
  }

  getUsers(params: {
    q?: string;
    plan?: string;
    status?: string;
    sort?: string;
    limit?: number;
    offset?: number;
  }) {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.plan) sp.set('plan', params.plan);
    if (params.status) sp.set('status', params.status);
    if (params.sort) sp.set('sort', params.sort);
    if (params.limit != null) sp.set('limit', String(params.limit));
    if (params.offset != null) sp.set('offset', String(params.offset));
    const qs = sp.toString();
    return this.request<AdminUsersListResponse>(`/v1/admin/users${qs ? `?${qs}` : ''}`);
  }

  getUserDetail(userId: string) {
    return this.request<UserDetailResponse>(`/v1/admin/users/${encodeURIComponent(userId)}`);
  }

  async updateUserStatus(userId: string, status: UserStatus) {
    await this.request(`/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async updateUserNickname(userId: string, nickname: string) {
    await this.request(`/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ nickname }),
    });
  }

  async grantEntitlement(
    userId: string,
    payload: { planCode: PlanCode; durationDays: number | null; note?: string },
  ) {
    await this.request(`/v1/admin/users/${encodeURIComponent(userId)}/entitlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  adjustUserCredits(userId: string, payload: AdminAdjustCreditsPayload) {
    return this.request<AdminAdjustCreditsResponse>(
      `/v1/admin/users/${encodeURIComponent(userId)}/credits`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  }

  async revokeEntitlement(userId: string, entitlementId: string) {
    await this.request(
      `/v1/admin/users/${encodeURIComponent(userId)}/entitlements/${encodeURIComponent(entitlementId)}`,
      { method: 'DELETE' },
    );
  }

  async kickSession(userId: string, sessionId: string) {
    await this.request(
      `/v1/admin/users/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' },
    );
  }

  generateRedeemCodes(payload: GenerateCodesPayload) {
    return this.request<GenerateCodesResponse>('/v1/admin/redeem-codes/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getRedeemCodes(params: {
    batch?: string;
    status?: RedeemCodeStatusFilter;
    limit?: number;
    offset?: number;
  }) {
    const sp = new URLSearchParams();
    if (params.batch) sp.set('batch', params.batch);
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.offset) sp.set('offset', String(params.offset));
    const qs = sp.toString();
    return this.request<RedeemCodesListResponse>(`/v1/admin/redeem-codes${qs ? `?${qs}` : ''}`);
  }

  revokeRedeemCode(codeId: string) {
    return this.request<RevokeRedeemCodeResponse>(
      `/v1/admin/redeem-codes/${encodeURIComponent(codeId)}/revoke`,
      { method: 'POST' },
    );
  }

  async deleteRedeemCode(codeId: string) {
    await this.request(`/v1/admin/redeem-codes/${encodeURIComponent(codeId)}`, {
      method: 'DELETE',
    });
  }

  batchActionRedeemCodes(payload: BatchRedeemCodesActionPayload) {
    return this.request<BatchRedeemCodesActionResponse>('/v1/admin/redeem-codes/batch-action', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async simulateRedeem(params: { code: string; clientBearerToken?: string }) {
    const token = params.clientBearerToken?.trim();
    if (!token) {
      throw new Error('实时模式调用 POST /v1/redeem 需填写客户端用户 Bearer Token');
    }
    const normalized = normalizeRedeemCode(params.code);
    const res = await this.request<Record<string, unknown>>('/v1/redeem', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code: normalized }),
    });
    // Backend hashes code with whitespace and hyphens stripped before SHA-256.
    const canonicalForHash = normalized.replace(/[\s\-－–—]+/g, '').toUpperCase();
    const hash = await sha256Hex(canonicalForHash);
    const rawExpires = res.expiresAt ?? res.planExpiresAt ?? res.newExpiresAt ?? null;
    return {
      ok: Boolean(res.redeemed ?? true),
      planCode: String(res.planCode || 'member'),
      newExpiresAt: typeof rawExpires === 'number' ? rawExpires : null,
      codeHashPreview: hash.slice(0, 16),
      userId: typeof res.userId === 'string' ? res.userId : undefined,
      nickname: typeof res.nickname === 'string' ? res.nickname : undefined,
      batch: typeof res.batch === 'string' ? res.batch : undefined,
      durationDays: typeof res.durationDays === 'number' ? res.durationDays : undefined,
    };
  }

  getSyncRecords(params: {
    userId?: string;
    q?: string;
    entityType?: string;
    includeDeleted?: boolean;
    limit?: number;
    offset?: number;
  }) {
    const sp = new URLSearchParams();
    if (params.userId) sp.set('userId', params.userId);
    if (params.q) sp.set('q', params.q);
    if (params.entityType) sp.set('entityType', params.entityType);
    if (params.includeDeleted) sp.set('includeDeleted', 'true');
    if (typeof params.limit === 'number') sp.set('limit', String(params.limit));
    if (typeof params.offset === 'number' && params.offset > 0) {
      sp.set('offset', String(params.offset));
    }
    const qs = sp.toString();
    return this.request<{ total?: number; records: SyncRecordSummary[] }>(
      `/v1/admin/sync-records${qs ? `?${qs}` : ''}`,
    );
  }

  getSyncRecordDetail(userId: string, entityType: SyncEntityType, entityId: string) {
    return this.request<SyncRecordDetail>(
      `/v1/admin/sync-records/${encodeURIComponent(userId)}/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
    );
  }

  async deleteSyncRecord(
    userId: string,
    entityType: SyncEntityType,
    entityId: string,
    hard: boolean,
  ) {
    await this.request(
      `/v1/admin/sync-records/${encodeURIComponent(userId)}/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}?hard=${hard}`,
      { method: 'DELETE' },
    );
  }

  getContentPacks() {
    return this.request<{ packs: ContentPack[] }>('/v1/admin/content/packs');
  }

  createContentPack(payload: CreateContentPackPayload) {
    return this.request<{ pack: ContentPack }>('/v1/admin/content/packs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateContentPack(packId: string, payload: UpdateContentPackPayload) {
    return this.request<{ pack: ContentPack }>(
      `/v1/admin/content/packs/${encodeURIComponent(packId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
  }

  async updateContentPackStatus(packId: string, status: PackStatus) {
    await this.request(`/v1/admin/content/packs/${encodeURIComponent(packId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async deleteContentPack(packId: string) {
    await this.request(`/v1/admin/content/packs/${encodeURIComponent(packId)}`, {
      method: 'DELETE',
    });
  }

  getPackGames(packId: string) {
    return this.request<{ games: ContentPackGame[] }>(
      `/v1/admin/content/packs/${encodeURIComponent(packId)}/games`,
    );
  }

  previewPackGames(
    packId: string,
    payload: {
      pgnText: string;
      defaultCategory?: 'modern' | 'ancient' | 'opening' | 'endgame';
      defaultTags?: string[];
    },
  ) {
    return this.request<PreviewPackGamesResponse>(
      `/v1/admin/content/packs/${encodeURIComponent(packId)}/games/preview`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  }

  importPackGames(
    packId: string,
    payload: {
      pgnText: string;
      defaultCategory?: 'modern' | 'ancient' | 'opening' | 'endgame';
      defaultTags?: string[];
    },
  ) {
    return this.request<ImportPackGamesResponse>(
      `/v1/admin/content/packs/${encodeURIComponent(packId)}/games`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  }

  patchPackGame(
    packId: string,
    gameId: string,
    payload: {
      category?: 'modern' | 'ancient' | 'opening' | 'endgame';
      sortOrder?: number;
      gameDate?: string;
      result?: string;
    },
  ) {
    return this.request<{ ok: boolean; packId: string; gameId: string; category: string }>(
      `/v1/admin/content/packs/${encodeURIComponent(packId)}/games/${encodeURIComponent(gameId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
  }

  async deletePackGame(packId: string, gameId: string) {
    await this.request(
      `/v1/admin/content/packs/${encodeURIComponent(packId)}/games/${encodeURIComponent(gameId)}`,
      { method: 'DELETE' },
    );
  }

  getPuzzlePool() {
    return this.request<{ puzzles: PuzzlePoolItem[]; enabledCount: number; totalCount: number }>(
      '/v1/admin/content/puzzle-pool',
    );
  }

  importPuzzlePool(puzzles: ImportPuzzlePoolInputItem[]) {
    return this.request<ImportPuzzlePoolResponse>('/v1/admin/content/puzzle-pool/import', {
      method: 'POST',
      body: JSON.stringify({ puzzles }),
    });
  }

  async updatePuzzlePoolItem(id: string, payload: UpdatePuzzlePoolPayload) {
    await this.request(`/v1/admin/content/puzzle-pool/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  upsertPackGameI18n(
    packId: string,
    gameId: string,
    locale: LocaleCode,
    payload: GameTranslationDto,
  ) {
    return this.request<{ ok: boolean; gameId: string; locale: string; status: string }>(
      `/v1/admin/content/packs/${encodeURIComponent(packId)}/games/${encodeURIComponent(gameId)}/i18n/${encodeURIComponent(locale)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
  }

  getI18nCoverage() {
    return this.request<I18nCoverageResponse>('/v1/admin/i18n/coverage');
  }

  triggerI18nTranslate(req: TriggerTranslateRequest, signal?: AbortSignal) {
    return this.request<TriggerTranslateResponse>('/v1/admin/i18n/translate', {
      method: 'POST',
      body: JSON.stringify(req),
      signal,
    });
  }

  getI18nJobs(limit = 50, entityType?: string) {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (entityType && entityType !== 'all') qs.set('entity_type', entityType);
    return this.request<{ jobs: TranslationJobDto[] }>(`/v1/admin/i18n/jobs?${qs.toString()}`);
  }

  updateI18nStatus(
    entityType: I18nEntityType | string,
    entityId: string,
    locale: LocaleCode,
    status: TranslationStatus,
  ) {
    return this.request<{ ok: boolean }>(
      `/v1/admin/i18n/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/${encodeURIComponent(locale)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    );
  }

  async deletePuzzlePoolItem(id: string) {
    await this.request(`/v1/admin/content/puzzle-pool/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  getDailyPuzzles() {
    return this.request<{ puzzles: DailyPuzzleOverride[] }>('/v1/admin/content/daily-puzzles');
  }

  upsertDailyPuzzle(payload: UpsertDailyPuzzlePayload) {
    return this.request<{ puzzle: DailyPuzzleOverride }>('/v1/admin/content/daily-puzzles', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async deleteDailyPuzzle(id: string) {
    await this.request(`/v1/admin/content/daily-puzzles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  getTrainingPuzzles(kind?: string) {
    const qs = kind ? `?kind=${encodeURIComponent(kind)}` : '';
    return this.request<{ version: number; items: TrainingPuzzleItem[] }>(
      `/v1/admin/content/training-puzzles${qs}`,
    );
  }

  previewTrainingPuzzles(items: UpsertTrainingPuzzleInput[]) {
    return this.request<BatchPreviewTrainingPuzzlesResponse>(
      '/v1/admin/content/training-puzzles/preview',
      {
        method: 'POST',
        body: JSON.stringify({ items: items.map(sanitizeTrainingPuzzleInput) }),
      },
    );
  }

  importTrainingPuzzles(items: UpsertTrainingPuzzleInput[]) {
    return this.request<BatchImportTrainingPuzzlesResponse>(
      '/v1/admin/content/training-puzzles/import',
      {
        method: 'POST',
        body: JSON.stringify({ items: items.map(sanitizeTrainingPuzzleInput) }),
      },
    );
  }

  upsertTrainingPuzzle(item: UpsertTrainingPuzzleInput) {
    return this.request<{ item: TrainingPuzzleItem }>('/v1/admin/content/training-puzzles', {
      method: 'PUT',
      body: JSON.stringify(sanitizeTrainingPuzzleInput(item)),
    });
  }

  async deleteTrainingPuzzle(itemKey: string, hard = false) {
    const qs = hard ? '?hard=true' : '';
    await this.request(`/v1/admin/content/training-puzzles/${encodeURIComponent(itemKey)}${qs}`, {
      method: 'DELETE',
    });
  }

  reauditTrainingPuzzles(params?: { kind?: string; quarantineFailed?: boolean }) {
    return this.request<ReauditTrainingPuzzlesResponse>(
      '/v1/admin/content/training-puzzles/reaudit',
      {
        method: 'POST',
        body: JSON.stringify({
          kind: params?.kind || null,
          quarantineFailed: Boolean(params?.quarantineFailed),
        }),
      },
    );
  }

  getGauntletDiversityReport() {
    return this.request<GauntletDiversityReport>(
      '/v1/admin/content/gauntlet/diversity-report',
    );
  }

  getPuzzleQualityReports(status?: string) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<{ reports: PuzzleQualityReportItem[] }>(
      `/v1/admin/content/puzzle-reports${qs}`,
    );
  }

  resolvePuzzleQualityReport(reportId: string, action: 'resolve' | 'dismiss' | 'deactivate') {
    return this.request<{ ok: boolean; status: string; deactivated: boolean }>(
      `/v1/admin/content/puzzle-reports/${encodeURIComponent(reportId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      },
    );
  }

  async previewDailyPuzzleHit(date: string): Promise<DailyPuzzleResolution> {
    const path = `/v1/content/daily-puzzle?date=${encodeURIComponent(date)}`;
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        headers: { Accept: 'application/json' },
      });
    } catch {
      const [poolRes, overridesRes] = await Promise.all([
        this.getPuzzlePool(),
        this.getDailyPuzzles(),
      ]);
      return resolveDailyPuzzleForDate(date, poolRes.puzzles, overridesRes.puzzles);
    }

    const data: Record<string, unknown> = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = data.detail ?? data.title;
      throw new Error(
        typeof detail === 'string' ? detail : `请求失败 (HTTP ${res.status})`,
      );
    }
    return mapPublicDailyPuzzleResponse(date, data);
  }

  getAuditLogs(
    params:
      | number
      | {
          q?: string;
          category?: AuditCategory | string;
          anomaliesOnly?: boolean;
          limit?: number;
          offset?: number;
        } = 80,
  ) {
    const qs = new URLSearchParams();
    if (typeof params === 'number') {
      qs.set('limit', String(params));
    } else {
      if (params.q && params.q.trim()) qs.set('q', params.q.trim());
      if (params.category && params.category !== 'all') qs.set('category', params.category);
      if (params.anomaliesOnly) qs.set('anomaliesOnly', 'true');
      if (typeof params.limit === 'number') qs.set('limit', String(params.limit));
      if (typeof params.offset === 'number' && params.offset > 0) qs.set('offset', String(params.offset));
    }
    const queryStr = qs.toString();
    return this.request<AuditLogsListResponse>(
      `/v1/admin/audit-logs${queryStr ? `?${queryStr}` : ''}`,
    );
  }

  getDownloadStats(days = 30, category: DownloadCategory = 'installers') {
    const qs = new URLSearchParams({ days: String(days), category });
    return this.request<DownloadStats>(`/v1/admin/downloads?${qs.toString()}`);
  }

  getDownloadChannel() {
    return this.request<DownloadChannel>('/v1/admin/download-channel');
  }

  updateDownloadChannel(payload: UpdateDownloadChannelPayload) {
    return this.request<DownloadChannel>('/v1/admin/download-channel', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  getBillingOrders(params?: {
    status?: string;
    channel?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.channel && params.channel !== 'all') qs.set('channel', params.channel);
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.limit != null) qs.set('limit', String(params.limit));
    if (params?.offset != null) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<AdminBillingOrdersListResponse>(`/v1/admin/billing/orders${suffix}`);
  }

  getBillingSkus() {
    return this.request<{ skus: AdminBillingSku[] }>('/v1/admin/billing/skus');
  }

  createBillingSku(payload: CreateBillingSkuPayload) {
    return this.request<{ sku: AdminBillingSku }>('/v1/admin/billing/skus', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateBillingSku(code: string, payload: UpdateBillingSkuPayload) {
    return this.request<{ sku: AdminBillingSku }>(
      `/v1/admin/billing/skus/${encodeURIComponent(code)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
  }

  getMessageCampaigns() {
    return this.request<AdminMessagesListResponse>('/v1/admin/messages');
  }

  broadcastMessage(payload: AdminBroadcastPayload) {
    return this.request<{ campaign: AdminMessageCampaign }>('/v1/admin/messages/broadcast', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  sendDirectMessage(payload: AdminDirectMessagePayload) {
    return this.request<{ messageId: string }>('/v1/admin/messages/direct', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  toggleMessageCampaign(campaignId: string, active: boolean) {
    return this.request<void>(`/v1/admin/messages/campaigns/${encodeURIComponent(campaignId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    });
  }

  deleteMessageCampaign(campaignId: string) {
    return this.request<void>(`/v1/admin/messages/campaigns/${encodeURIComponent(campaignId)}`, {
      method: 'DELETE',
    });
  }

  getVisionFeedback(params?: {
    status?: string;
    appName?: string;
    limit?: number;
    offset?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.appName) qs.set('appName', params.appName);
    if (params?.limit != null) qs.set('limit', String(params.limit));
    if (params?.offset != null) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<VisionFeedbackListResponse>(`/v1/admin/vision/feedback${suffix}`);
  }

  async updateVisionFeedback(id: string, payload: UpdateVisionFeedbackPayload) {
    await this.request(`/v1/admin/vision/feedback/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  batchUpdateVisionFeedback(payload: {
    ids: string[];
    status?: string;
    fixedInModelVersion?: string;
  }) {
    return this.request<{ ok: boolean; updatedCount: number }>(
      '/v1/admin/vision/feedback/batch-update',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  }

  notifyVisionFeedback(payload: NotifyVisionFeedbackPayload) {
    return this.request<NotifyVisionFeedbackResponse>('/v1/admin/vision/feedback/notify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getVisionFeedbackImageDataUrl(id: string): Promise<string> {
    const headers: Record<string, string> = {};
    const token = getStoredSessionToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(
      `${this.baseUrl}/v1/admin/vision/feedback/${encodeURIComponent(id)}/image`,
      { headers },
    );
    if (res.status === 401) {
      setStoredSessionToken('');
      this.onUnauthorized('会话已过期，请重新登录');
      throw new Error('会话已过期，请重新登录');
    }
    if (!res.ok) {
      throw new Error(`加载样本图片失败 (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片内容失败'));
      reader.readAsDataURL(blob);
    });
  }

  async exportVisionFeedbackNdjson(params?: {
    status?: string;
    appName?: string;
    limit?: number;
  }): Promise<string> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.appName?.trim()) qs.set('appName', params.appName.trim());
    if (params?.limit != null) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const headers: Record<string, string> = {};
    const token = getStoredSessionToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${this.baseUrl}/v1/admin/vision/feedback/export${suffix}`, {
      headers,
    });
    if (res.status === 401) {
      setStoredSessionToken('');
      this.onUnauthorized('会话已过期，请重新登录');
      throw new Error('会话已过期，请重新登录');
    }
    if (!res.ok) {
      throw new Error(`导出失败 (HTTP ${res.status})`);
    }
    return await res.text();
  }
}
