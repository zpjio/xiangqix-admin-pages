export type ThemeMode = 'dark' | 'light';
export type AdminTab =
  | 'overview'
  | 'users'
  | 'orders'
  | 'commercialization'
  | 'ai'
  | 'vision'
  | 'messages'
  | 'codes'
  | 'sync'
  | 'content'
  | 'i18n'
  | 'downloads'
  | 'audit';

export type LocaleCode = 'zh-CN' | 'zh-TW' | 'en' | 'vi';
export type TranslationStatus = 'draft' | 'machine' | 'reviewed' | 'verified';
export type I18nEntityType =
  | 'content_pack'
  | 'content_pack_game'
  | 'training_puzzle'
  | 'daily_puzzle'
  | 'puzzle_pool'
  | 'inbox_campaign';

export const ALL_LOCALES: LocaleCode[] = ['zh-CN', 'zh-TW', 'en', 'vi'];
export const TARGET_LOCALES: LocaleCode[] = ['zh-TW', 'en', 'vi'];

export interface CanonicalMoveNode {
  id: string;
  uci?: string | null;
  nags?: string[];
  evalCp?: number | null;
  shapes?: string[];
  children: string[];
}

export interface CanonicalMoveTree {
  rootId: string;
  nodes: Record<string, CanonicalMoveNode>;
}

export interface PackTranslationDto {
  title: string;
  subtitle: string;
  description: string;
  tags: string[];
  status?: TranslationStatus | string | null;
  isStale?: boolean | null;
  updatedAt?: number | null;
}

export interface GameTranslationDto {
  title: string;
  redPlayer: string;
  blackPlayer: string;
  event: string;
  openingTag: string;
  tags: string[];
  notes: string;
  comments: Record<string, string>;
  status?: TranslationStatus | string | null;
  isStale?: boolean | null;
  updatedAt?: number | null;
}

export interface PuzzleTranslationDto {
  title: string;
  hint: string;
  sourceLabel: string;
  badge?: string | null;
  eggNote?: string | null;
  stampText?: string | null;
  status?: TranslationStatus | string | null;
  isStale?: boolean | null;
}

export interface SkuTranslationDto {
  name: string;
  description: string;
  badge: string | null;
}

export interface MessageTranslationDto {
  title: string;
  body: string;
  actionLabel?: string | null;
  status?: TranslationStatus | string | null;
  isStale?: boolean | null;
}

export interface LocaleCoverageCell {
  locale: LocaleCode;
  translated: number;
  verified: number;
  reviewed?: number;
  machine: number;
  stale: number;
  missing: number;
}

export interface EntityCoverageRow {
  entityType: I18nEntityType | string;
  total: number;
  locales: LocaleCoverageCell[];
}

export interface I18nCoverageResponse {
  entities: EntityCoverageRow[];
}

export interface TriggerTranslateRequest {
  entityType: I18nEntityType | string;
  entityId?: string;
  entityIds?: string[];
  targetLocales?: LocaleCode[];
  force?: boolean;
  limit?: number;
  markStatus?: 'machine' | 'reviewed';
}

export interface TriggerTranslateResultItem {
  entityId: string;
  locale: LocaleCode;
  status: string;
  error?: string;
}

export interface TriggerTranslateResponse {
  entityType: string;
  attempted: number;
  succeeded: number;
  failed: number;
  results: TriggerTranslateResultItem[];
}

export interface TranslationJobDto {
  id: string;
  entityType: string;
  entityId: string;
  targetLocale: LocaleCode | string;
  status: string;
  providerId?: string | null;
  modelName?: string | null;
  errorMessage?: string | null;
  createdAt: number;
  finishedAt?: number | null;
}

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
  translations?: Record<string, SkuTranslationDto>;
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
  translations?: Record<string, MessageTranslationDto>;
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
  translations?: Record<string, MessageTranslationDto>;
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
  translations?: Record<string, MessageTranslationDto>;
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
  translations?: Record<string, SkuTranslationDto>;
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
  translations?: Record<string, SkuTranslationDto>;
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
  mobilePointsBalance?: number | null;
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

export interface AdminMobilePointsLedgerItem {
  id: string;
  type: 'earn' | 'spend' | string;
  action: string;
  title: string;
  amount: number;
  balanceAfter: number;
  createdAt: number;
}

export interface AdminMobilePointsSummary {
  balance: number;
  totalEarned: number;
  totalSpent: number;
  consecutiveDays: number;
  lastCheckInDate?: string | null;
  syncedAt: number;
  ledger: AdminMobilePointsLedgerItem[];
}

export interface UserDetailResponse {
  user: AdminUserSummary & { syncSeq: number };
  entitlements: UserEntitlement[];
  sessions: UserSession[];
  mobilePoints?: AdminMobilePointsSummary | null;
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

export type PackCategory = 'modern' | 'ancient' | 'opening' | 'endgame';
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
  translations?: Record<string, PackTranslationDto>;
}

export interface ContentPackGame {
  id: string;
  packId: string;
  sortOrder: number;
  category?: string;
  title: string;
  redPlayer: string;
  blackPlayer: string;
  event: string;
  opening: string;
  result: string;
  fingerprint: string;
  pgnText: string;
  tree?: CanonicalMoveTree;
  tags?: string[];
  notes?: string;
  createdAt: number;
  translations?: Record<string, GameTranslationDto>;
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
  translations?: Record<string, PackTranslationDto>;
}

export interface UpdateContentPackPayload {
  title?: string;
  subtitle?: string;
  description?: string;
  category?: PackCategory;
  tier?: PackTier;
  status?: PackStatus;
  tags?: string[];
  translations?: Record<string, PackTranslationDto>;
}

export interface ImportPackGamesResponse {
  importedCount: number;
  skippedDuplicateCount: number;
  totalGamesCount: number;
}

export interface PackGamePreviewItem {
  index: number;
  title: string;
  event: string;
  redPlayer: string;
  blackPlayer: string;
  openingTag: string;
  result: string;
  category: string;
  movesCount: number;
  variationCount: number;
  commentsCount: number;
  duplicate: boolean;
  valid: boolean;
  error: string | null;
}

export interface PreviewPackGamesResponse {
  total: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  items: PackGamePreviewItem[];
}

export type PuzzleCategory = 'tactics' | 'ancient' | 'endgame';
export type PuzzleDifficulty =
  | 'basic'
  | 'intermediate'
  | 'hard'
  | 'master'
  | '基础'
  | '进阶'
  | '高难'
  | '宗师';
export type PuzzleSideToMove = 'red' | 'black';

export type DailyPuzzleTheme =
  | 'festival_red'
  | 'festival_moon'
  | 'solar_term'
  | 'classic_egg';

export type DailyPuzzleThemeScope = 'translated_only' | 'all' | 'zh_only';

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
  theme?: DailyPuzzleTheme | string | null;
  themeScope?: DailyPuzzleThemeScope | string | null;
  badge?: string | null;
  eggNote?: string | null;
  stampText?: string | null;
  translations?: Record<string, PuzzleTranslationDto>;
}

export interface UpdatePuzzlePoolPayload {
  enabled?: boolean;
  title?: string;
  category?: PuzzleCategory;
  difficulty?: PuzzleDifficulty;
  stars?: number;
  hint?: string;
  sourceLabel?: string;
  theme?: DailyPuzzleTheme | string | null;
  themeScope?: DailyPuzzleThemeScope | string | null;
  badge?: string | null;
  eggNote?: string | null;
  stampText?: string | null;
  translations?: Record<string, PuzzleTranslationDto>;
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
  theme?: DailyPuzzleTheme | string | null;
  themeScope?: DailyPuzzleThemeScope | string | null;
  badge?: string | null;
  eggNote?: string | null;
  stampText?: string | null;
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
  theme?: DailyPuzzleTheme | string | null;
  themeScope?: DailyPuzzleThemeScope | string | null;
  badge?: string | null;
  eggNote?: string | null;
  stampText?: string | null;
  updatedAt: number;
  translations?: Record<string, PuzzleTranslationDto>;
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
  theme?: DailyPuzzleTheme | string | null;
  themeScope?: DailyPuzzleThemeScope | string | null;
  badge?: string | null;
  eggNote?: string | null;
  stampText?: string | null;
  translations?: Record<string, PuzzleTranslationDto>;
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
    theme?: DailyPuzzleTheme | string | null;
    themeScope?: DailyPuzzleThemeScope | string | null;
    badge?: string | null;
    eggNote?: string | null;
    stampText?: string | null;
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

export type TrainingPuzzleKind =
  | 'tactic'
  | 'endgame'
  | 'blindfold'
  | 'anti_trap'
  | 'daily'
  | 'gauntlet'
  | 'assessment';

export type ServerAuditSeverity = 'pass' | 'warn' | 'high';

export interface ServerAuditIssue {
  code: string;
  severity: ServerAuditSeverity;
  title: string;
  detail: string;
}

export interface ServerAuditEngineLine {
  multipv: number;
  firstMove: string;
  pv: string[];
  scoreCp: number;
  mateIn?: number | null;
  depth: number;
}

export interface ServerPuzzleAuditProof {
  auditVersion: number;
  engineVersion: string;
  nnueLoaded: boolean;
  nnueFingerprint?: string | null;
  policy: string;
  severity: ServerAuditSeverity;
  solverVerified: boolean;
  uniquenessVerified: boolean;
  pieceCount: number;
  phaseTag: 'opening' | 'middlegame' | 'endgame' | string;
  issues: ServerAuditIssue[];
  topLines: ServerAuditEngineLine[];
  auditedAtMs: number;
}

export interface GauntletRealmDiversityItem {
  realmKey: string;
  total: number;
  opening: number;
  middlegame: number;
  endgame: number;
  oneMove: number;
  multiMove: number;
  maxAttackerSteps: number;
  antiTrapCount: number;
  mateCount: number;
  tacticCount: number;
  warnings: string[];
}

export interface GauntletDiversityReport {
  totalPuzzles: number;
  realms: GauntletRealmDiversityItem[];
  healthy: boolean;
}

export interface ReauditTrainingPuzzlesResponse {
  total: number;
  passCount: number;
  warnCount: number;
  highCount: number;
  quarantinedCount: number;
  nnueLoaded: boolean;
  nnueFingerprint?: string | null;
  gauntletDiversity?: GauntletDiversityReport | null;
}

export interface PuzzleQualityReportItem {
  id: string;
  itemKey: string;
  kind: string;
  fen: string;
  playedIccs?: string | null;
  reasonCode: string;
  detail: string;
  puzzleSource: string;
  puzzleVersion: number;
  clientVersion?: string | null;
  status: 'open' | 'resolved' | 'dismissed' | string;
  createdAt: number;
}

export type DifficultyCode = 'basic' | 'intermediate' | 'hard' | 'master';

export interface TrainingPuzzleTranslationDto {
  locale?: LocaleCode | string;
  title: string;
  meta?: Record<string, unknown>;
  status?: TranslationStatus | string | null;
  sourceHash?: string;
  isStale?: boolean | null;
  updatedAt?: number | null;
}

export interface TrainingPuzzleItem {
  itemKey: string;
  kind: TrainingPuzzleKind;
  title: string;
  category: string;
  categoryLabel: string;
  difficulty?: DifficultyCode | string;
  fen: string;
  solutionIccs: string[];
  meta: Record<string, unknown>;
  accessTier: 'free' | 'pro';
  packTag: string;
  minClientVersion?: string | null;
  sortOrder: number;
  isActive: boolean;
  version: number;
  auditStatus?: 'pending' | 'pass' | 'warn' | 'fail' | string;
  auditVersion?: number;
  auditProof?: ServerPuzzleAuditProof | null;
  auditedAt?: number | null;
  quarantineReason?: string | null;
  translations?: Record<string, TrainingPuzzleTranslationDto>;
}

export interface UpsertTrainingPuzzleInput {
  itemKey: string;
  kind: TrainingPuzzleKind;
  title?: string;
  category?: string;
  categoryLabel?: string;
  difficulty?: DifficultyCode | string;
  fen: string;
  solutionIccs: string[];
  meta?: Record<string, unknown>;
  translations?: Record<string, TrainingPuzzleTranslationDto>;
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
  auditProof?: ServerPuzzleAuditProof | null;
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
