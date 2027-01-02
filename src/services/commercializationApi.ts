export interface AdminPlanFeatures {
  maxSyncedGames: number;
  maxDevices: number;
  syncReview: boolean;
  cloudBookChannel: string;
  visionDaily: number;
  snapshotDays: number;
  linkAutoPlay: boolean;
  aiCoach: boolean;
  aiCoachDaily: number;
  liveBroadcast: boolean;
}

export interface AdminPlanDto {
  code: string;
  name: string;
  active: boolean;
  features: AdminPlanFeatures;
}

export interface UpdatePlanInput {
  name?: string;
  active?: boolean;
  features?: AdminPlanFeatures;
}

interface RawPlanFeatures {
  max_synced_games?: number;
  maxSyncedGames?: number;
  max_devices?: number;
  maxDevices?: number;
  sync_review?: boolean;
  syncReview?: boolean;
  cloud_book_channel?: string;
  cloudBookChannel?: string;
  vision_daily?: number;
  visionDaily?: number;
  snapshot_days?: number;
  snapshotDays?: number;
  link_auto_play?: boolean;
  linkAutoPlay?: boolean;
  ai_coach?: boolean;
  aiCoach?: boolean;
  ai_coach_daily?: number;
  aiCoachDaily?: number;
  live_broadcast?: boolean;
  liveBroadcast?: boolean;
}

interface RawPlanDto {
  code: string;
  name: string;
  active: boolean;
  features?: RawPlanFeatures | null;
}

function normalizePlanFeatures(raw?: RawPlanFeatures | null): AdminPlanFeatures {
  const f = raw ?? {};
  return {
    maxSyncedGames: f.max_synced_games ?? f.maxSyncedGames ?? 0,
    maxDevices: f.max_devices ?? f.maxDevices ?? 0,
    syncReview: f.sync_review ?? f.syncReview ?? false,
    cloudBookChannel: f.cloud_book_channel ?? f.cloudBookChannel ?? 'base',
    visionDaily: f.vision_daily ?? f.visionDaily ?? 0,
    snapshotDays: f.snapshot_days ?? f.snapshotDays ?? 0,
    linkAutoPlay: f.link_auto_play ?? f.linkAutoPlay ?? false,
    aiCoach: f.ai_coach ?? f.aiCoach ?? false,
    aiCoachDaily: f.ai_coach_daily ?? f.aiCoachDaily ?? 0,
    liveBroadcast: f.live_broadcast ?? f.liveBroadcast ?? false,
  };
}

function serializePlanFeatures(f: AdminPlanFeatures) {
  const aiCoachDaily = Number(f.aiCoachDaily) || 0;
  return {
    max_synced_games: Number(f.maxSyncedGames) || 0,
    max_devices: Number(f.maxDevices) || 0,
    sync_review: Boolean(f.syncReview),
    cloud_book_channel: f.cloudBookChannel || 'base',
    vision_daily: Number(f.visionDaily) || 0,
    snapshot_days: Number(f.snapshotDays) || 0,
    link_auto_play: Boolean(f.linkAutoPlay),
    ai_coach: aiCoachDaily > 0,
    ai_coach_daily: aiCoachDaily,
    live_broadcast: Boolean(f.liveBroadcast),
  };
}

function normalizePlan(raw: RawPlanDto): AdminPlanDto {
  return {
    code: raw.code,
    name: raw.name,
    active: Boolean(raw.active),
    features: normalizePlanFeatures(raw.features),
  };
}

export interface AdminBillingCouponDto {
  id: string;
  code: string;
  description: string;
  discountType: 'fixed_cents' | 'percent_off';
  discountValue: number;
  minAmountCents: number;
  skuCodes: string[];
  maxUses: number | null;
  usedCount: number;
  perUserLimit: number;
  startsAt: number | null;
  endsAt: number | null;
  campaignTag: string;
  active: boolean;
}

export interface CreateCouponInput {
  code: string;
  description: string;
  discountType: 'fixed_cents' | 'percent_off';
  discountValue: number;
  minAmountCents: number;
  skuCodes: string[];
  maxUses: number | null;
  perUserLimit: number;
  startsAtMs?: number | null;
  endsAtMs?: number | null;
  campaignTag: string;
}

export interface AdminAffiliatePartnerDto {
  code: string;
  partnerName: string;
  downloadChannelCode: string | null;
  couponCode: string | null;
  commissionBps: number;
  enabled: boolean;
  notes: string | null;
  totalOrders: number;
  pendingCommissionCents: number;
  settledCommissionCents: number;
}

export interface UpsertAffiliateInput {
  code: string;
  partnerName: string;
  downloadChannelCode?: string | null;
  couponCode?: string | null;
  commissionBps: number;
  enabled: boolean;
  notes?: string | null;
}

export interface AdminAffiliateCommissionDto {
  id: string;
  partnerCode: string;
  orderId: string;
  userId: string;
  orderAmountCents: number;
  commissionBps: number;
  commissionCents: number;
  status: 'pending' | 'settled' | 'reversed';
  createdAt: number;
  settledAt: number | null;
}

export interface AdminMobilePointsQuotas {
  aiHint: number;
  gameReview: number;
  puzzleHint: number;
}

export interface AdminMobilePointsCosts {
  aiHint: number;
  gameReview: number;
  puzzleHint: number;
}

export interface AdminMobilePointsDailyTasks {
  dailyPlay: number;
  dailyPuzzle: number;
  dailyMistake: number;
}

export interface AdminMobilePointsConfigValues {
  welcomeBonus: number;
  checkinCycleRewards: number[];
  dailyFreeQuotas: AdminMobilePointsQuotas;
  featureCosts: AdminMobilePointsCosts;
  dailyTaskRewards: AdminMobilePointsDailyTasks;
}

export interface AdminMobilePointsConfigDto extends AdminMobilePointsConfigValues {
  version: number;
  updatedAt: number;
}

export interface AdminMobilePointsConfigResponse {
  config: AdminMobilePointsConfigDto;
  defaults: AdminMobilePointsConfigValues;
}

export interface ExpiryReminderRunStats {
  scannedUsers: number;
  sentMessages: number;
  weappSent?: number;
}

export interface CommercializationClientOptions {
  /** API base URL (e.g. '' for same-origin or import.meta.env.VITE_API_BASE). */
  apiBase?: string;
  /** Admin bearer token if auth is header-based (omit if cookie-based). */
  token?: string | null;
}

async function requestJson<T>(
  path: string,
  init: RequestInit,
  opts: CommercializationClientOptions,
): Promise<T> {
  const base = (opts.apiBase ?? '').replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
  };
  const res = await fetch(`${base}${path}`, {
    credentials: 'include',
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { detail?: string; message?: string };
      detail = err.detail || err.message || detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export function createCommercializationApi(opts: CommercializationClientOptions = {}) {
  return {
    async listPlans(): Promise<AdminPlanDto[]> {
      const data = await requestJson<{ plans: RawPlanDto[] }>('/v1/admin/plans', { method: 'GET' }, opts);
      return (data.plans ?? []).map(normalizePlan);
    },
    async updatePlan(code: string, input: UpdatePlanInput): Promise<AdminPlanDto> {
      const payload = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        ...(input.features ? { features: serializePlanFeatures(input.features) } : {}),
      };
      const data = await requestJson<{ plan?: RawPlanDto } & RawPlanDto>(
        `/v1/admin/plans/${encodeURIComponent(code)}`,
        { method: 'PUT', body: JSON.stringify(payload) },
        opts,
      );
      return normalizePlan(data.plan ?? data);
    },
    async listCoupons(): Promise<AdminBillingCouponDto[]> {
      const data = await requestJson<{ coupons: AdminBillingCouponDto[] }>(
        '/v1/admin/billing/coupons',
        { method: 'GET' },
        opts,
      );
      return data.coupons ?? [];
    },
    async createCoupon(input: CreateCouponInput): Promise<AdminBillingCouponDto> {
      const data = await requestJson<{ coupon?: AdminBillingCouponDto } & AdminBillingCouponDto>(
        '/v1/admin/billing/coupons',
        { method: 'POST', body: JSON.stringify(input) },
        opts,
      );
      return data.coupon ?? data;
    },
    async patchCoupon(couponId: string, active: boolean): Promise<AdminBillingCouponDto> {
      const data = await requestJson<{ coupon?: AdminBillingCouponDto } & AdminBillingCouponDto>(
        `/v1/admin/billing/coupons/${encodeURIComponent(couponId)}`,
        { method: 'PATCH', body: JSON.stringify({ active }) },
        opts,
      );
      return data.coupon ?? data;
    },
    async listAffiliates(): Promise<AdminAffiliatePartnerDto[]> {
      const data = await requestJson<{ affiliates: AdminAffiliatePartnerDto[] }>(
        '/v1/admin/affiliates',
        { method: 'GET' },
        opts,
      );
      return data.affiliates ?? [];
    },
    async upsertAffiliate(input: UpsertAffiliateInput): Promise<AdminAffiliatePartnerDto> {
      return requestJson<AdminAffiliatePartnerDto>(
        '/v1/admin/affiliates',
        { method: 'POST', body: JSON.stringify(input) },
        opts,
      );
    },
    async listAffiliateCommissions(partnerCode?: string): Promise<AdminAffiliateCommissionDto[]> {
      const qs = partnerCode ? `?partnerCode=${encodeURIComponent(partnerCode)}` : '';
      const data = await requestJson<{ commissions: AdminAffiliateCommissionDto[] }>(
        `/v1/admin/affiliates/commissions${qs}`,
        { method: 'GET' },
        opts,
      );
      return data.commissions ?? [];
    },
    async updateAffiliateCommissionStatus(
      commissionId: string,
      status: 'pending' | 'settled' | 'reversed',
    ): Promise<AdminAffiliateCommissionDto> {
      const data = await requestJson<
        { commission?: AdminAffiliateCommissionDto } & AdminAffiliateCommissionDto
      >(
        `/v1/admin/affiliates/commissions/${encodeURIComponent(commissionId)}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        opts,
      );
      return data.commission ?? data;
    },
    async getMobilePointsConfig(): Promise<AdminMobilePointsConfigResponse> {
      return requestJson<AdminMobilePointsConfigResponse>(
        '/v1/admin/mobile-points-config',
        { method: 'GET' },
        opts,
      );
    },
    async updateMobilePointsConfig(
      input: AdminMobilePointsConfigValues,
    ): Promise<AdminMobilePointsConfigResponse> {
      return requestJson<AdminMobilePointsConfigResponse>(
        '/v1/admin/mobile-points-config',
        { method: 'PUT', body: JSON.stringify(input) },
        opts,
      );
    },
    async runExpiryReminders(): Promise<ExpiryReminderRunStats> {
      return requestJson<ExpiryReminderRunStats>(
        '/v1/admin/messages/run-expiry-reminders',
        { method: 'POST', body: '{}' },
        opts,
      );
    },
  };
}
