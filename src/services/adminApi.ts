import {
  calculateEntitlementExtension,
  generateRedeemCodeString,
  normalizeRedeemCode,
} from '../lib/adminLogic';
import { sha256Hex } from '../lib/format';
import type {
  AdminUserSummary,
  AuditLogEntry,
  DataSourceMode,
  GenerateCodesPayload,
  GenerateCodesResponse,
  OverviewResponse,
  PlanCode,
  RedeemCodesListResponse,
  RedeemSimulateResponse,
  SyncEntityType,
  SyncRecordDetail,
  SyncRecordSummary,
  UserDetailResponse,
  UserEntitlement,
  UserStatus,
} from '../types/admin';
import { createInitialMockState, type MockState } from './mockDataset';

export interface AdminApiClient {
  mode: DataSourceMode;
  login(token: string): Promise<{ sessionToken: string; accessMode: string }>;
  logout(): Promise<void>;
  getOverview(): Promise<OverviewResponse>;
  getUsers(params: { q?: string; plan?: string; status?: string }): Promise<{ users: AdminUserSummary[] }>;
  getUserDetail(userId: string): Promise<UserDetailResponse>;
  updateUserStatus(userId: string, status: UserStatus): Promise<void>;
  grantEntitlement(
    userId: string,
    payload: { planCode: PlanCode; durationDays: number; note?: string },
  ): Promise<void>;
  revokeEntitlement(userId: string, entitlementId: string): Promise<void>;
  kickSession(userId: string, sessionId: string): Promise<void>;
  generateRedeemCodes(payload: GenerateCodesPayload): Promise<GenerateCodesResponse>;
  getRedeemCodes(params: { batch?: string }): Promise<RedeemCodesListResponse>;
  simulateRedeem(params: {
    code: string;
    userId?: string;
    clientBearerToken?: string;
  }): Promise<RedeemSimulateResponse>;
  getSyncRecords(params: {
    userId?: string;
    entityType?: string;
    includeDeleted?: boolean;
  }): Promise<{ records: SyncRecordSummary[] }>;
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
  getAuditLogs(limit?: number): Promise<{ logs: AuditLogEntry[] }>;
  resetSandbox?(): void;
  getDemoCodesHint?(): { code: string; batch: string; durationDays: number }[];
}

const SESSION_KEY = 'xqx_admin_session_v1';
const MOCK_STORAGE_KEY = 'xqx_admin_mock_state_v1';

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

export class LiveAdminApiClient implements AdminApiClient {
  mode: DataSourceMode = 'live';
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
    const data = await res.json().catch(() => ({}));

    if (res.status === 401 && path !== '/v1/admin/login' && path !== '/v1/redeem') {
      setStoredSessionToken('');
      const msg = data.detail || '会话已过期，请重新登录';
      this.onUnauthorized(msg);
      throw new Error(msg);
    }
    if (!res.ok) {
      throw new Error(data.detail || data.title || `请求失败 (HTTP ${res.status})`);
    }
    return data as T;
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

  getUsers(params: { q?: string; plan?: string; status?: string }) {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.plan) sp.set('plan', params.plan);
    if (params.status) sp.set('status', params.status);
    const qs = sp.toString();
    return this.request<{ users: AdminUserSummary[] }>(`/v1/admin/users${qs ? `?${qs}` : ''}`);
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

  async grantEntitlement(
    userId: string,
    payload: { planCode: PlanCode; durationDays: number; note?: string },
  ) {
    await this.request(`/v1/admin/users/${encodeURIComponent(userId)}/entitlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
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

  getRedeemCodes(params: { batch?: string }) {
    const sp = new URLSearchParams();
    if (params.batch) sp.set('batch', params.batch);
    const qs = sp.toString();
    return this.request<RedeemCodesListResponse>(`/v1/admin/redeem-codes${qs ? `?${qs}` : ''}`);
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
    const hash = await sha256Hex(normalized);
    return {
      ok: true,
      userId: String(res.userId || 'live-user'),
      nickname: String(res.nickname || '已认证客户端用户'),
      batch: String(res.batch || 'live'),
      codeId: String(res.codeId || 'redeemed'),
      durationDays: Number(res.durationDays || 0),
      previousExpiresAt: (res.previousExpiresAt as number | null) ?? null,
      newExpiresAt: Number(res.planExpiresAt || res.newExpiresAt || Date.now()),
      codeHashPreview: hash.slice(0, 16),
    };
  }

  getSyncRecords(params: { userId?: string; entityType?: string; includeDeleted?: boolean }) {
    const sp = new URLSearchParams();
    if (params.userId) sp.set('userId', params.userId);
    if (params.entityType) sp.set('entityType', params.entityType);
    if (params.includeDeleted) sp.set('includeDeleted', 'true');
    const qs = sp.toString();
    return this.request<{ records: SyncRecordSummary[] }>(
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

  getAuditLogs(limit = 80) {
    return this.request<{ logs: AuditLogEntry[] }>(`/v1/admin/audit-logs?limit=${limit}`);
  }
}

export class MockAdminApiClient implements AdminApiClient {
  mode: DataSourceMode = 'mock';
  private state: MockState;

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): MockState {
    try {
      const raw = localStorage.getItem(MOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MockState;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.syncRecords)) {
          return parsed;
        }
      }
    } catch {
      // fall through to fresh state
    }
    const fresh = createInitialMockState();
    this.persist(fresh);
    return fresh;
  }

  private persist(next = this.state) {
    this.state = next;
    try {
      localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }

  resetSandbox() {
    const fresh = createInitialMockState();
    this.persist(fresh);
  }

  getDemoCodesHint() {
    const codeById = new Map(this.state.codes.map((c) => [c.id, c]));
    return Object.entries(this.state.seedPlaintextMap)
      .map(([code, codeId]) => {
        const rec = codeById.get(codeId);
        if (!rec || rec.usedCount >= rec.maxUses) return null;
        return { code, batch: rec.batch, durationDays: rec.durationDays };
      })
      .filter((x): x is { code: string; batch: string; durationDays: number } => Boolean(x));
  }

  private appendAudit(
    actor: string,
    action: string,
    userId: string | null,
    detail: Record<string, unknown>,
    ip = '101.88.24.16',
  ) {
    const entry: AuditLogEntry = {
      id: this.state.nextAuditId++,
      createdAt: Date.now(),
      actor,
      action,
      userId,
      ip,
      detail,
    };
    this.state.auditLogs.unshift(entry);
  }

  private recomputeUserPlan(userId: string) {
    const user = this.state.users.find((u) => u.userId === userId);
    if (!user) return;
    const now = Date.now();
    const ents = this.state.entitlementsByUser[userId] || [];
    let maxEnd = 0;
    for (const e of ents) {
      if (e.active && e.endsAt > now && e.endsAt > maxEnd) {
        maxEnd = e.endsAt;
      }
    }
    if (maxEnd > now) {
      user.planCode = 'member';
      user.planExpiresAt = maxEnd;
    } else {
      user.planCode = 'free';
      user.planExpiresAt = ents.length > 0 ? Math.max(...ents.map((e) => e.endsAt)) : null;
    }
  }

  private async delay(ms = 90) {
    await new Promise((r) => setTimeout(r, ms));
  }

  async login(token: string) {
    await this.delay(120);
    const now = Date.now();
    if (this.state.lockedUntil && now < this.state.lockedUntil) {
      const mins = Math.ceil((this.state.lockedUntil - now) / 60_000);
      throw new Error(`Redis 防爆破已冻结当前 IP，请 ${mins} 分钟后再试`);
    }
    const trimmed = token.trim();
    if (trimmed === 'xqx-demo-token' || trimmed.length >= 16) {
      this.state.failedLoginAttempts = 0;
      this.state.lockedUntil = null;
      this.appendAudit('admin', 'admin.login_success', null, {
        mode: 'sandbox',
        accessMode: this.state.accessMode,
      });
      this.persist();
      const sessionToken = 'mock_sess_' + Math.random().toString(36).slice(2, 14);
      setStoredSessionToken(sessionToken);
      return { sessionToken, accessMode: this.state.accessMode };
    }

    this.state.failedLoginAttempts += 1;
    const remaining = Math.max(0, 5 - this.state.failedLoginAttempts);
    this.appendAudit('anonymous', 'admin.login_failed', null, {
      attempt: this.state.failedLoginAttempts,
      maxAttempts: 5,
    });
    if (this.state.failedLoginAttempts >= 5) {
      this.state.lockedUntil = now + 30 * 60_000;
      this.appendAudit('anonymous', 'admin.ip_locked', null, {
        freezeMinutes: 30,
        reason: '5 consecutive failed token verifications',
      });
      this.persist();
      throw new Error('密钥连续 5 次校验失败，Redis 防爆破已冻结当前 IP 30 分钟');
    }
    this.persist();
    throw new Error(`管理员密钥校验失败（剩余 ${remaining} 次尝试机会，演示口令可用 xqx-demo-token）`);
  }

  async logout() {
    await this.delay(60);
    this.appendAudit('admin', 'admin.logout', null, {});
    this.persist();
    setStoredSessionToken('');
  }

  async getOverview(): Promise<OverviewResponse> {
    await this.delay(80);
    const now = Date.now();
    const activeUsers = this.state.users.filter((u) => u.status === 'active').length;
    const bannedUsers = this.state.users.filter((u) => u.status === 'banned').length;
    const activeMembers = this.state.users.filter(
      (u) => u.planCode === 'member' && (u.planExpiresAt || 0) > now,
    ).length;

    let desktop = 0;
    let weapp = 0;
    let h5 = 0;
    for (const list of Object.values(this.state.sessionsByUser)) {
      for (const s of list) {
        if (s.platform === 'desktop') desktop++;
        else if (s.platform === 'weapp') weapp++;
        else h5++;
      }
    }

    const totalSyncedGames = this.state.users.reduce((acc, u) => acc + u.syncedGamesCount, 0);
    const totalSyncStorageBytes = this.state.users.reduce((acc, u) => acc + u.totalSyncBytes, 0);
    const nonGameActiveRecords = this.state.syncRecords.filter(
      (r) => !r.deleted && r.entityType !== 'game',
    ).length;
    const totalRedeemCodes = this.state.codes.reduce((acc, c) => acc + c.maxUses, 0);
    const usedRedeemCodes = this.state.codes.reduce((acc, c) => acc + c.usedCount, 0);

    return {
      accessMode: this.state.accessMode,
      totalUsers: this.state.users.length,
      activeUsers,
      bannedUsers,
      activeMembers,
      activeSessions: desktop + weapp + h5,
      sessionBreakdown: { desktop, weapp, h5 },
      totalSyncedGames,
      totalSyncedRecords: totalSyncedGames + nonGameActiveRecords + 704,
      totalSyncStorageBytes,
      usedRedeemCodes,
      totalRedeemCodes,
      wxConfigured: this.state.wxConfigured,
      smtpConfigured: this.state.smtpConfigured,
      features: { ...this.state.features },
    };
  }

  async getUsers(params: { q?: string; plan?: string; status?: string }) {
    await this.delay(80);
    const q = (params.q || '').trim().toLowerCase();
    const filtered = this.state.users.filter((u) => {
      if (params.plan && u.planCode !== params.plan) return false;
      if (params.status && u.status !== params.status) return false;
      if (!q) return true;
      const idHit = u.identities.some((i) => i.providerUid.toLowerCase().includes(q));
      return (
        u.nickname.toLowerCase().includes(q) || u.userId.toLowerCase().includes(q) || idHit
      );
    });
    return { users: filtered.map((u) => ({ ...u })) };
  }

  async getUserDetail(userId: string): Promise<UserDetailResponse> {
    await this.delay(80);
    const user = this.state.users.find((u) => u.userId === userId);
    if (!user) throw new Error('未找到对应用户记录');
    return {
      user: { ...user },
      entitlements: [...(this.state.entitlementsByUser[userId] || [])],
      sessions: [...(this.state.sessionsByUser[userId] || [])],
    };
  }

  async updateUserStatus(userId: string, status: UserStatus) {
    await this.delay(100);
    const user = this.state.users.find((u) => u.userId === userId);
    if (!user) throw new Error('未找到对应用户');
    const prevStatus = user.status;
    user.status = status;
    let revokedSessions = 0;
    if (status === 'banned') {
      revokedSessions = (this.state.sessionsByUser[userId] || []).length;
      this.state.sessionsByUser[userId] = [];
      user.activeDevicesCount = 0;
    }
    this.appendAudit(
      'admin',
      status === 'banned' ? 'user.banned' : 'user.unbanned',
      userId,
      { prevStatus, nextStatus: status, revokedSessions },
    );
    this.persist();
  }

  async grantEntitlement(
    userId: string,
    payload: { planCode: PlanCode; durationDays: number; note?: string },
  ) {
    await this.delay(100);
    const user = this.state.users.find((u) => u.userId === userId);
    if (!user) throw new Error('未找到对应用户');
    const calc = calculateEntitlementExtension(user.planExpiresAt, payload.durationDays);
    const ent: UserEntitlement = {
      id: `ent_${Math.random().toString(36).slice(2, 8)}`,
      planCode: payload.planCode,
      source: 'admin_grant',
      sourceRef: payload.note || '后台人工开通',
      startsAt: calc.startsAt,
      endsAt: calc.endsAt,
      active: true,
    };
    if (!this.state.entitlementsByUser[userId]) {
      this.state.entitlementsByUser[userId] = [];
    }
    this.state.entitlementsByUser[userId].unshift(ent);
    this.recomputeUserPlan(userId);
    this.appendAudit('admin', 'entitlement.granted', userId, {
      entitlementId: ent.id,
      durationDays: calc.addedDays,
      stacked: calc.isStacked,
      note: ent.sourceRef,
    });
    this.persist();
  }

  async revokeEntitlement(userId: string, entitlementId: string) {
    await this.delay(90);
    const ents = this.state.entitlementsByUser[userId] || [];
    const target = ents.find((e) => e.id === entitlementId);
    if (!target) throw new Error('未找到该会员权益记录');
    target.active = false;
    target.endsAt = Math.min(target.endsAt, Date.now());
    this.recomputeUserPlan(userId);
    this.appendAudit('admin', 'entitlement.revoked', userId, {
      entitlementId,
      source: target.source,
    });
    this.persist();
  }

  async kickSession(userId: string, sessionId: string) {
    await this.delay(80);
    const list = this.state.sessionsByUser[userId] || [];
    const target = list.find((s) => s.sessionId === sessionId);
    this.state.sessionsByUser[userId] = list.filter((s) => s.sessionId !== sessionId);
    const user = this.state.users.find((u) => u.userId === userId);
    if (user) {
      user.activeDevicesCount = this.state.sessionsByUser[userId].length;
    }
    this.appendAudit('admin', 'session.kicked', userId, {
      sessionId,
      deviceName: target?.deviceName || sessionId,
    });
    this.persist();
  }

  async generateRedeemCodes(payload: GenerateCodesPayload): Promise<GenerateCodesResponse> {
    await this.delay(130);
    const count = Math.max(1, Math.min(200, Math.floor(payload.count)));
    const durationDays = Math.max(1, Math.min(36500, Math.floor(payload.durationDays)));
    const maxUses = Math.max(1, Math.min(10000, Math.floor(payload.maxUses)));
    const now = Date.now();
    const expiresAt = payload.expiresInDays ? now + payload.expiresInDays * 86_400_000 : null;

    const plaintextCodes: string[] = [];
    for (let i = 0; i < count; i++) {
      const code = generateRedeemCodeString();
      const hash = await sha256Hex(code);
      const id = `rc_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 6)}`;
      this.state.codes.unshift({
        id,
        batch: payload.batch,
        planCode: payload.planCode,
        durationDays,
        usedCount: 0,
        maxUses,
        expiresAt,
        createdAt: now,
        codeHash: hash,
      });
      this.state.codeHashIndex[hash] = id;
      plaintextCodes.push(code);
    }

    this.appendAudit('admin', 'redeem_codes.generated', null, {
      batch: payload.batch,
      count,
      durationDays,
      maxUses,
      expiresAt,
    });
    this.persist();
    return {
      batch: payload.batch,
      codes: plaintextCodes,
      durationDays,
      maxUses,
      expiresAt,
    };
  }

  async getRedeemCodes(params: { batch?: string }): Promise<RedeemCodesListResponse> {
    await this.delay(80);
    const q = (params.batch || '').trim().toLowerCase();
    const codes = q
      ? this.state.codes.filter((c) => c.batch.toLowerCase().includes(q))
      : [...this.state.codes];
    const redemptions = q
      ? this.state.redemptions.filter((r) => r.batch.toLowerCase().includes(q))
      : [...this.state.redemptions];
    return { codes, redemptions };
  }

  async simulateRedeem(params: {
    code: string;
    userId?: string;
  }): Promise<RedeemSimulateResponse> {
    await this.delay(130);
    const normalized = normalizeRedeemCode(params.code);
    if (!/^XQX-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) {
      throw new Error('兑换码格式无效，标准格式应为 XQX-XXXX-XXXX-XXXX');
    }

    const user = this.state.users.find((u) => u.userId === params.userId);
    if (!user) throw new Error('请选择有效的测试核销用户');
    if (user.status === 'banned') {
      this.appendAudit('user', 'redeem.failed_banned', user.userId, { codeHint: normalized.slice(-4) });
      this.persist();
      throw new Error('该账号处于已封禁状态，服务端已拒绝核销请求 (HTTP 403)');
    }

    const hash = await sha256Hex(normalized);
    const codeId = this.state.codeHashIndex[hash] || this.state.seedPlaintextMap[normalized];
    const codeRec = this.state.codes.find((c) => c.id === codeId);
    if (!codeRec) {
      this.appendAudit('user', 'redeem.failed_invalid', user.userId, { hashPrefix: hash.slice(0, 12) });
      this.persist();
      throw new Error('兑换码不存在或 SHA-256 哈希校验未命中 (HTTP 404)');
    }

    const now = Date.now();
    if (codeRec.expiresAt && codeRec.expiresAt < now) {
      throw new Error('该兑换码已超过兑换有效期，无法核销 (HTTP 410)');
    }
    if (codeRec.usedCount >= codeRec.maxUses) {
      throw new Error('该兑换码已达到最大使用次数上限 (HTTP 409)');
    }

    const previousExpiresAt = user.planExpiresAt;
    const calc = calculateEntitlementExtension(previousExpiresAt, codeRec.durationDays, now);
    codeRec.usedCount += 1;

    if (!this.state.entitlementsByUser[user.userId]) {
      this.state.entitlementsByUser[user.userId] = [];
    }
    this.state.entitlementsByUser[user.userId].unshift({
      id: `ent_${Math.random().toString(36).slice(2, 8)}`,
      planCode: codeRec.planCode,
      source: 'redeem_code',
      sourceRef: `${codeRec.batch} (${codeRec.id})`,
      startsAt: calc.startsAt,
      endsAt: calc.endsAt,
      active: true,
    });
    this.recomputeUserPlan(user.userId);

    this.state.redemptions.unshift({
      id: `red_${Math.random().toString(36).slice(2, 8)}`,
      userId: user.userId,
      nickname: user.nickname,
      batch: codeRec.batch,
      codeId: codeRec.id,
      redeemedAt: now,
      durationDays: codeRec.durationDays,
    });

    this.appendAudit('user', 'redeem.succeeded', user.userId, {
      batch: codeRec.batch,
      codeId: codeRec.id,
      durationDays: codeRec.durationDays,
      stacked: calc.isStacked,
    });
    this.persist();

    return {
      ok: true,
      userId: user.userId,
      nickname: user.nickname,
      batch: codeRec.batch,
      codeId: codeRec.id,
      durationDays: codeRec.durationDays,
      previousExpiresAt,
      newExpiresAt: calc.endsAt,
      codeHashPreview: hash.slice(0, 16),
    };
  }

  async getSyncRecords(params: {
    userId?: string;
    entityType?: string;
    includeDeleted?: boolean;
  }) {
    await this.delay(80);
    const uid = (params.userId || '').trim().toLowerCase();
    const filtered = this.state.syncRecords.filter((r) => {
      if (!params.includeDeleted && r.deleted) return false;
      if (params.entityType && r.entityType !== params.entityType) return false;
      if (uid && !r.userId.toLowerCase().includes(uid) && !r.nickname.toLowerCase().includes(uid)) {
        return false;
      }
      return true;
    });
    return {
      records: filtered.map(({ payload: _payload, ...summary }) => ({ ...summary })),
    };
  }

  async getSyncRecordDetail(
    userId: string,
    entityType: SyncEntityType,
    entityId: string,
  ): Promise<SyncRecordDetail> {
    await this.delay(70);
    const rec = this.state.syncRecords.find(
      (r) => r.userId === userId && r.entityType === entityType && r.entityId === entityId,
    );
    if (!rec) throw new Error('未找到对应的云端同步记录');
    return JSON.parse(JSON.stringify(rec));
  }

  async deleteSyncRecord(
    userId: string,
    entityType: SyncEntityType,
    entityId: string,
    hard: boolean,
  ) {
    await this.delay(100);
    const idx = this.state.syncRecords.findIndex(
      (r) => r.userId === userId && r.entityType === entityType && r.entityId === entityId,
    );
    if (idx === -1) throw new Error('目标记录不存在或已被移除');

    const rec = this.state.syncRecords[idx];
    const wasActive = !rec.deleted;
    const user = this.state.users.find((u) => u.userId === userId);

    if (hard) {
      if (user && wasActive) {
        if (rec.entityType === 'game') {
          user.syncedGamesCount = Math.max(0, user.syncedGamesCount - 1);
        }
        user.totalSyncBytes = Math.max(0, user.totalSyncBytes - rec.payloadBytes);
      }
      this.state.syncRecords.splice(idx, 1);
      this.appendAudit('admin', 'sync.hard_deleted', userId, {
        entityType,
        entityId,
        hard: true,
      });
    } else {
      if (user && wasActive) {
        if (rec.entityType === 'game') {
          user.syncedGamesCount = Math.max(0, user.syncedGamesCount - 1);
        }
        user.totalSyncBytes = Math.max(0, user.totalSyncBytes - rec.payloadBytes + 128);
      }
      rec.deleted = true;
      rec.serverVersion += 1;
      rec.payloadBytes = 128;
      rec.updatedAt = Date.now();
      if (user) user.syncSeq = Math.max(user.syncSeq + 1, rec.serverVersion);
      this.appendAudit('admin', 'sync.soft_deleted', userId, {
        entityType,
        entityId,
        hard: false,
        newVersion: rec.serverVersion,
      });
    }
    this.persist();
  }

  async getAuditLogs(limit = 80) {
    await this.delay(70);
    return { logs: this.state.auditLogs.slice(0, limit).map((l) => ({ ...l })) };
  }
}
