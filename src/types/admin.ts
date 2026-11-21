export type DataSourceMode = 'mock' | 'live';
export type ThemeMode = 'dark' | 'light';
export type AdminTab = 'overview' | 'users' | 'codes' | 'sync' | 'audit';

export type PlanCode = 'member' | 'free';
export type UserStatus = 'active' | 'banned';
export type SyncEntityType = 'game' | 'folder' | 'bookmark' | 'mistake_card' | 'pref' | 'kv';

export interface AdminFeatures {
  syncEnabled: boolean;
  weappLoginEnabled: boolean;
  qrWeappLoginEnabled: boolean;
  emailLoginEnabled: boolean;
  redeemUiEnabled: boolean;
}

export interface OverviewResponse {
  accessMode: 'public' | 'loopback' | string;
  totalUsers: number;
  activeUsers: number;
  bannedUsers: number;
  activeMembers: number;
  activeSessions: number;
  sessionBreakdown?: {
    desktop: number;
    weapp: number;
    h5: number;
  };
  totalSyncedGames: number;
  totalSyncedRecords: number;
  totalSyncStorageBytes: number;
  usedRedeemCodes: number;
  totalRedeemCodes: number;
  wxConfigured: boolean;
  smtpConfigured: boolean;
  features: AdminFeatures;
}

export interface UserIdentity {
  provider: 'weapp' | 'email' | 'apple' | string;
  providerUid: string;
}

export interface AdminUserSummary {
  userId: string;
  nickname: string;
  identities: UserIdentity[];
  planCode: PlanCode;
  planExpiresAt: number | null;
  syncedGamesCount: number;
  totalSyncBytes: number;
  activeDevicesCount: number;
  status: UserStatus;
  createdAt: number;
  syncSeq?: number;
}

export interface UserEntitlement {
  id: string;
  planCode: PlanCode;
  source: 'admin_grant' | 'redeem_code' | 'purchase' | string;
  sourceRef?: string | null;
  startsAt: number;
  endsAt: number;
  active: boolean;
}

export interface UserSession {
  sessionId: string;
  deviceName: string;
  platform: 'desktop' | 'weapp' | 'h5' | string;
  appVersion: string;
  lastSeenAt: number;
  ip?: string;
}

export interface UserDetailResponse {
  user: AdminUserSummary & { syncSeq: number };
  entitlements: UserEntitlement[];
  sessions: UserSession[];
}

export interface RedeemCodeRecord {
  id: string;
  batch: string;
  planCode: PlanCode;
  durationDays: number;
  usedCount: number;
  maxUses: number;
  expiresAt: number | null;
  createdAt: number;
  codeHash?: string;
}

export interface RedemptionRecord {
  id?: string;
  userId: string;
  nickname: string;
  batch: string;
  codeId: string;
  redeemedAt: number;
  durationDays?: number;
}

export interface RedeemCodesListResponse {
  codes: RedeemCodeRecord[];
  redemptions: RedemptionRecord[];
}

export interface GenerateCodesPayload {
  batch: string;
  planCode: PlanCode;
  durationDays: number;
  count: number;
  maxUses: number;
  expiresInDays?: number;
}

export interface GenerateCodesResponse {
  batch: string;
  codes: string[];
  durationDays: number;
  maxUses: number;
  expiresAt: number | null;
}

export interface RedeemSimulateResponse {
  ok: boolean;
  userId: string;
  nickname: string;
  batch: string;
  codeId: string;
  durationDays: number;
  previousExpiresAt: number | null;
  newExpiresAt: number;
  codeHashPreview: string;
}

export interface SyncRecordSummary {
  userId: string;
  nickname: string;
  entityType: SyncEntityType;
  entityId: string;
  titlePreview: string;
  fingerprint: string;
  serverVersion: number;
  payloadBytes: number;
  deviceId: string;
  updatedAt: number;
  deleted: boolean;
}

export interface SyncRecordDetail extends SyncRecordSummary {
  payload: {
    pgn?: string;
    fen?: string;
    moves?: string[];
    red?: string;
    black?: string;
    event?: string;
    result?: string;
    [key: string]: unknown;
  };
}

export interface AuditLogEntry {
  id: number;
  createdAt: number;
  actor: string;
  action: string;
  userId: string | null;
  ip: string | null;
  detail: Record<string, unknown>;
}

export type AuditRiskLevel = 'normal' | 'sensitive' | 'anomaly';

export type AuditCategory =
  | 'all'
  | 'auth'
  | 'entitlement'
  | 'risk'
  | 'redeem'
  | 'sync';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info' | 'warning';
}

export interface BatchSummary {
  batch: string;
  codeCount: number;
  totalUsed: number;
  totalCapacity: number;
  ratePercent: number;
  durationDays: number;
  latestCreatedAt: number;
  expiresAt: number | null;
}
