export type ThemeMode = 'dark' | 'light';
export type AdminTab = 'overview' | 'users' | 'orders' | 'commercialization' | 'ai' | 'vision' | 'messages' | 'codes' | 'sync' | 'content' | 'downloads' | 'audit';

export type DownloadPlatform = 'macos' | 'windows' | 'linux' | 'other';
export type DownloadSource = 'website' | 'desktop' | 'cdn' | 'other';
export type DownloadCategory = 'installers' | 'weights' | 'all';

export interface DownloadFileStat {
  fileKey: string;
  count: number;
  lastAt: number;
}

export interface DownloadDayStat {
  day: string;
  count: number;
  byPlatform?: Record<string, number>;
}

export interface DownloadPlatformStat {
  platform: string;
  count: number;
}

export interface DownloadSourceStat {
  source: string;
  count: number;
}

export interface DownloadVersionStat {
  version: string;
  count: number;
  lastAt: number;
}

export interface DownloadStats {
  days: number;
  category?: DownloadCategory;
  total: number;
  uniqueIps?: number;
  today?: number;
  yesterday?: number;
  byFile: DownloadFileStat[];
  byDay: DownloadDayStat[];
  byPlatform: DownloadPlatformStat[];
  bySource?: DownloadSourceStat[];
  byVersion?: DownloadVersionStat[];
}

export type DownloadChannelMode = 'ecs' | 'cdn';

export interface DownloadChannel {
  mode: DownloadChannelMode;
  cdnBase: string;
  /** 是否已配置 URL 鉴权主密钥 A（不回显密钥明文） */
  cdnAuthConfigured: boolean;
  /** 是否已配置 URL 鉴权备密钥 B（不回显密钥明文） */
  cdnAuthKeyBConfigured?: boolean;
}

export interface UpdateDownloadChannelPayload {
  mode?: DownloadChannelMode;
  cdnBase?: string;
  cdnAuthKeyA?: string;
  cdnAuthKeyB?: string;
}

export type PlanCode = 'member_yearly' | 'member' | 'free';
export type UserStatus = 'active' | 'banned';
export type SyncEntityType = 'game' | 'folder' | 'bookmark' | 'mistake_card' | 'pref' | 'kv';

export interface AdminFeatures {
  syncEnabled: boolean;
  weappLoginEnabled: boolean;
  qrWeappLoginEnabled: boolean;
  emailLoginEnabled: boolean;
  redeemUiEnabled: boolean;
  billingEnabled?: boolean;
}

export interface AdminBillingOrder {
  orderId: string;
  outTradeNo: string;
  userId: string;
  userNickname: string;
  skuCode: string;
  skuName: string;
  planCode: string;
  amountCents: number;
  amountYuan: string;
  couponCode?: string | null;
  discountCents?: number;
  channel: string;
  provider: string;
  providerOrderId?: string | null;
  remarkCode?: string | null;
  status: string;
  entitlementId?: string | null;
  paidAt?: number | null;
  createdAt: number;
}

export interface AdminBillingOrdersStats {
  totalOrders: number;
  paidOrders: number;
  paidAmountCents: number;
  awaitingApprovalOrders: number;
  pendingOrders: number;
}

export interface AdminBillingOrdersListResponse {
  total?: number;
  stats?: AdminBillingOrdersStats;
  orders: AdminBillingOrder[];
}

export interface AdminBillingSku {
  code: string;
  name: string;
  description: string;
  planCode: 'member' | 'member_yearly' | string;
  durationDays: number | null;
  priceCents: number;
  originalPriceCents: number | null;
  badge: string | null;
  recommended: boolean;
  sortOrder: number;
  active: boolean;
  includesLinkAutoPlay: boolean;
  updatedAt: number;
}

export interface AdminMessageCampaign {
  id: string;
  category: 'system' | 'membership' | 'promo' | 'content' | string;
  title: string;
  body: string;
  audience: 'all' | 'free' | 'member' | 'member_only' | 'member_yearly' | 'expiring_soon' | string;
  platforms: string[];
  actionType: 'none' | 'open_upgrade' | 'open_url' | 'open_sync' | string;
  actionLabel?: string | null;
  actionTarget?: string | null;
  active: boolean;
  readCount: number;
  publishedAt: number;
  expiresAt?: number | null;
  createdAt: number;
}

export interface AdminDirectMessageRecord {
  id: string;
  userId: string;
  userNickname: string;
  category: 'system' | 'membership' | 'promo' | 'content' | string;
  title: string;
  body: string;
  platforms: string[];
  actionType: 'none' | 'open_upgrade' | 'open_url' | 'open_sync' | string;
  actionLabel?: string | null;
  actionTarget?: string | null;
  dedupeKey?: string | null;
  readAt?: number | null;
  createdAt: number;
}

export interface AdminMessagesListResponse {
  campaigns: AdminMessageCampaign[];
  directMessages?: AdminDirectMessageRecord[];
}

export interface AdminBroadcastPayload {
  category: 'system' | 'membership' | 'promo' | 'content';
  title: string;
  body: string;
  audience: 'all' | 'free' | 'member' | 'member_only' | 'member_yearly' | 'expiring_soon';
  platforms: string[];
  actionType?: 'none' | 'open_upgrade' | 'open_url' | 'open_sync';
  actionLabel?: string;
  actionTarget?: string;
  expiresInDays?: number;
}

export interface AdminDirectMessagePayload {
  userId: string;
  category: 'system' | 'membership' | 'promo' | 'content';
  title: string;
  body: string;
  platforms: string[];
  actionType?: 'none' | 'open_upgrade' | 'open_url' | 'open_sync';
  actionLabel?: string;
  actionTarget?: string;
}

export interface CreateBillingSkuPayload {
  code: string;
  name: string;
  description: string;
  planCode: 'member' | 'member_yearly';
  durationDays: number | null;
  priceCents: number;
  originalPriceCents: number | null;
  badge: string | null;
  recommended: boolean;
  sortOrder: number;
  active: boolean;
}

export interface UpdateBillingSkuPayload {
  name?: string;
  description?: string;
  planCode?: 'member' | 'member_yearly';
  durationDays?: number | null;
  priceCents?: number;
  originalPriceCents?: number | null;
  badge?: string | null;
  recommended?: boolean;
  sortOrder?: number;
  active?: boolean;
}

export interface OverviewResponse {
  accessMode: 'public' | 'loopback' | string;
  totalUsers: number;
  activeUsers: number;
  bannedUsers: number;
  activeMembers: number;
  yearlyMembers?: number;
  lifetimeMembers?: number;
  expiringSoonMembers?: number;
  paidOrdersCount?: number;
  paidAmountCents?: number;
  paidAmount7dCents?: number;
  awaitingApprovalOrders?: number;
  pendingCommissionsCount?: number;
  pendingCommissionsCents?: number;
  recentAnomalies24h?: number;
  activeSessions: number;
  sessionBreakdown?: {
    desktop: number;
    weapp: number;
    h5: number;
  };
  onlineUsers15m?: number;
  onlineSessions15m?: number;
  onlineBreakdown15m?: {
    desktop: number;
    weapp: number;
    h5: number;
  };
  activeUsers24h?: number;
  totalSyncedGames: number;
  totalSyncedRecords: number;
  totalSyncStorageBytes: number;
  usedRedeemCodes: number;
  totalRedeemCodes: number;
  publishedPacks?: number;
  enabledPoolPuzzles?: number;
  publishedDailyPuzzles?: number;
  wxConfigured: boolean;
  smtpConfigured: boolean;
  features: AdminFeatures;
}

export interface UserIdentity {
  provider: 'weapp' | 'email' | 'apple' | string;
  providerUid: string;
}

export type AdminUserPlanFilter =
  | ''
  | 'member'
  | 'member_only'
  | 'member_yearly'
  | 'lifetime'
  | 'expiring_soon'
  | 'free';

export type AdminUserSort =
  | 'created_desc'
  | 'expires_asc'
  | 'games_desc'
  | 'devices_desc';

export interface AdminUsersStats {
  totalUsers: number;
  activeMembers: number;
  yearlyMembers: number;
  lifetimeMembers: number;
  expiringSoonMembers: number;
  bannedUsers: number;
}

export interface AdminUserSummary {
  userId: string;
  nickname: string;
  identities: UserIdentity[];
  planCode: PlanCode;
  planExpiresAt: number | null;
  creditsBalance?: number;
  syncedGamesCount: number;
  totalSyncBytes: number;
  activeDevicesCount: number;
  status: UserStatus;
  createdAt: number;
  syncSeq?: number;
}

export interface AdminUsersListResponse {
  total: number;
  stats?: AdminUsersStats;
  users: AdminUserSummary[];
}

export interface AdminAdjustCreditsPayload {
  delta: number;
  reason: string;
  refId?: string;
}

export interface AdminAdjustCreditsResponse {
  userId: string;
  delta: number;
  balanceAfter: number;
}

export interface UserEntitlement {
  id: string;
  planCode: PlanCode;
  source: 'admin' | 'admin_grant' | 'redeem' | 'redeem_code' | 'purchase' | 'billing' | 'referral' | string;
  sourceRef?: string | null;
  startsAt: number;
  endsAt: number | null;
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

export type RedeemCodeStatusFilter =
  | 'all'
  | 'active'
  | 'unused'
  | 'exhausted'
  | 'expired'
  | 'revoked';

export type RedeemCodeDerivedStatus = 'active' | 'exhausted' | 'expired' | 'revoked';

export interface RedeemCodeRecord {
  id: string;
  batch: string;
  planCode: PlanCode;
  durationDays: number;
  usedCount: number;
  maxUses: number;
  expiresAt: number | null;
  revokedAt?: number | null;
  createdAt: number;
  codeHash?: string;
}

export interface RedemptionRecord {
  id?: string;
  userId: string;
  nickname: string;
  batch: string;
  planCode?: PlanCode | string;
  codeId: string;
  redeemedAt: number;
  durationDays?: number;
}

export interface RedeemCodesListResponse {
  total?: number;
  codes: RedeemCodeRecord[];
  redemptions: RedemptionRecord[];
  batches?: BatchSummary[];
}

export interface RevokeRedeemCodeResponse {
  id: string;
  revokedAt: number;
}

export interface BatchRedeemCodesActionPayload {
  action: 'revoke' | 'delete';
  batch?: string;
  codeIds?: string[];
}

export interface BatchRedeemCodesActionResponse {
  action: 'revoke' | 'delete' | string;
  affected: number;
  skipped: number;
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
  planCode?: PlanCode | string;
  codes: string[];
  durationDays: number;
  maxUses: number;
  expiresAt: number | null;
}

export interface RedeemSimulateResponse {
  ok: boolean;
  planCode: string;
  newExpiresAt: number | null;
  codeHashPreview: string;
  userId?: string;
  nickname?: string;
  batch?: string;
  durationDays?: number;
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

export type PackCategory = 'classic' | 'master' | 'tournament' | 'opening' | 'endgame';
export type PackStatus = 'draft' | 'published' | 'archived';
export type PackTier = PlanCode;

export interface ContentPack {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: PackCategory;
  tier: PackTier;
  status: PackStatus;
  tags: string[];
  version: number;
  gamesCount: number;
  publishedAt: number | null;
  updatedAt: number;
  createdAt: number;
}

export interface ContentPackGame {
  id: string;
  packId: string;
  sortOrder: number;
  title: string;
  redPlayer: string;
  blackPlayer: string;
  event: string;
  opening: string;
  result: string;
  fingerprint: string;
  pgnText: string;
  createdAt: number;
}

export interface CreateContentPackPayload {
  slug: string;
  title: string;
  subtitle?: string;
  description?: string;
  category: PackCategory;
  tier: PackTier;
  status?: PackStatus;
  tags?: string[];
}

export interface UpdateContentPackPayload {
  title?: string;
  subtitle?: string;
  description?: string;
  category?: PackCategory;
  tier?: PackTier;
  status?: PackStatus;
  tags?: string[];
}

export interface ImportPackGamesResponse {
  importedCount: number;
  skippedDuplicateCount: number;
  totalGamesCount: number;
}

export type PuzzleCategory = 'tactics' | 'ancient' | 'endgame';
export type PuzzleDifficulty = '基础' | '进阶' | '高难' | '宗师';
export type PuzzleSideToMove = 'red' | 'black';

export interface PuzzlePoolItem {
  id: string;
  title: string;
  category: PuzzleCategory;
  difficulty: PuzzleDifficulty;
  stars: number;
  sourceLabel: string;
  fen: string;
  sideToMove: PuzzleSideToMove;
  solutionIccs: string[];
  hint: string;
  enabled: boolean;
  fingerprint: string;
  createdAt: number;
}

export interface ImportPuzzlePoolInputItem {
  title: string;
  category?: string;
  difficulty?: string;
  stars?: number;
  fen: string;
  sideToMove?: PuzzleSideToMove;
  solutionIccs: string[];
  hint?: string;
  sourceLabel?: string;
}

export interface ImportPuzzlePoolResponse {
  importedCount: number;
  skippedDuplicateCount: number;
  invalidCount: number;
  enabledPoolCount: number;
  totalPoolCount: number;
}

export interface DailyPuzzleOverride {
  id: string;
  puzzleDate: string; // YYYY-MM-DD (UTC+8)
  title: string;
  category: PuzzleCategory;
  difficulty: PuzzleDifficulty;
  stars: number;
  sourceLabel: string;
  status: 'published' | 'draft';
  fen: string;
  sideToMove: PuzzleSideToMove;
  solutionIccs: string[];
  hint: string;
  updatedAt: number;
}

export interface UpsertDailyPuzzlePayload {
  puzzleDate: string;
  title: string;
  category: PuzzleCategory;
  difficulty: PuzzleDifficulty;
  stars: number;
  sourceLabel: string;
  status: 'published' | 'draft';
  fen: string;
  sideToMove: PuzzleSideToMove;
  solutionIccs: string[];
  hint: string;
}

export interface DailyPuzzleResolution {
  date: string;
  hitSource: 'override' | 'pool_rotation' | 'client_fallback';
  algorithmSeed: string;
  dayIndex: number;
  poolSlotIndex: number | null;
  enabledPoolSize: number;
  puzzle: {
    id: string;
    title: string;
    category: PuzzleCategory;
    difficulty: PuzzleDifficulty;
    stars: number;
    sourceLabel: string;
    fen: string;
    sideToMove: PuzzleSideToMove;
    solutionIccs: string[];
    hint: string;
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
  | 'billing'
  | 'risk'
  | 'redeem'
  | 'messages'
  | 'content'
  | 'sync';

export interface AuditLogsListResponse {
  total?: number;
  anomalyCount?: number;
  logs: AuditLogEntry[];
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info' | 'warning';
}

export interface BatchSummary {
  batch: string;
  planCode?: PlanCode | string;
  codeCount: number;
  unusedCount?: number;
  revokedCount?: number;
  expiredCount?: number;
  totalUsed: number;
  totalCapacity: number;
  activeCapacity?: number;
  ratePercent: number;
  durationDays: number;
  latestCreatedAt: number;
  expiresAt: number | null;
}

export type TrainingPuzzleKind = 'tactic' | 'endgame' | 'blindfold' | 'anti_trap' | 'daily';

export interface TrainingPuzzleItem {
  itemKey: string;
  kind: TrainingPuzzleKind;
  title: string;
  category: string;
  categoryLabel: string;
  fen: string;
  solutionIccs: string[];
  meta: Record<string, unknown>;
  accessTier: 'free' | 'pro';
  packTag: string;
  minClientVersion?: string | null;
  sortOrder: number;
  isActive: boolean;
  version: number;
}

export interface UpsertTrainingPuzzleInput {
  itemKey: string;
  kind: TrainingPuzzleKind;
  title: string;
  category?: string;
  categoryLabel?: string;
  fen: string;
  solutionIccs: string[];
  meta?: Record<string, unknown>;
  accessTier?: 'free' | 'pro';
  packTag?: string;
  minClientVersion?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export interface TrainingPuzzlePreviewItem {
  itemKey: string;
  title: string;
  kind: string;
  accessTier: string;
  valid: boolean;
  error?: string | null;
  sideToMove?: string | null;
  pieceCount: number;
  boardRows: string[];
}

export interface BatchPreviewTrainingPuzzlesResponse {
  total: number;
  validCount: number;
  invalidCount: number;
  results: TrainingPuzzlePreviewItem[];
}

export interface BatchImportTrainingPuzzlesResponse {
  imported: number;
  latestVersion: number;
}

export type VisionFeedbackStatus = 'pending' | 'reviewed' | 'exported' | 'fixed' | 'ignored';

export interface VisionFeedbackItem {
  id: string;
  userId: string;
  source: string;
  appName: string;
  imageSha256: string;
  ossKey: string;
  imageBytes: number;
  predictedFen: string;
  correctedFen: string;
  orientation: string;
  modelId: string;
  confidencePct: number | null;
  platform: string;
  appVersion: string;
  note: string;
  status: VisionFeedbackStatus | string;
  fixedInModelVersion: string | null;
  notifiedAt: string | null;
  createdAt: string;
}

export interface VisionFeedbackAppStat {
  appName: string;
  count: number;
}

export interface VisionFeedbackListResponse {
  items: VisionFeedbackItem[];
  total: number;
  appStats: VisionFeedbackAppStat[];
}

export interface UpdateVisionFeedbackPayload {
  status?: VisionFeedbackStatus;
  fixedInModelVersion?: string;
  markNotified?: boolean;
}

export interface NotifyVisionFeedbackPayload {
  modelVersion: string;
  appName?: string;
  title?: string;
  body?: string;
  dryRun?: boolean;
}

export interface NotifyVisionFeedbackResponse {
  ok: boolean;
  dryRun: boolean;
  modelVersion: string;
  appName: string | null;
  notifiedUsers: number;
  updatedSamples: number;
}
