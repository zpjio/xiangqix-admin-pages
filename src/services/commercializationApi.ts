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

export interface ExpiryReminderRunStats {
  scannedUsers: number;
  sentMessages: number;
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
      const data = await requestJson<{ plans: AdminPlanDto[] }>('/v1/admin/plans', { method: 'GET' }, opts);
      return data.plans ?? [];
    },
    async updatePlan(code: string, input: UpdatePlanInput): Promise<AdminPlanDto> {
      return requestJson<AdminPlanDto>(
        `/v1/admin/plans/${encodeURIComponent(code)}`,
        { method: 'PUT', body: JSON.stringify(input) },
        opts,
      );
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
      return requestJson<AdminBillingCouponDto>(
        '/v1/admin/billing/coupons',
        { method: 'POST', body: JSON.stringify(input) },
        opts,
      );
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
    async runExpiryReminders(): Promise<ExpiryReminderRunStats> {
      return requestJson<ExpiryReminderRunStats>(
        '/v1/admin/messages/run-expiry-reminders',
        { method: 'POST', body: '{}' },
        opts,
      );
    },
  };
}
