import type {
  AuditCategory,
  AuditLogEntry,
  AuditRiskLevel,
  BatchSummary,
  DailyPuzzleOverride,
  DailyPuzzleResolution,
  PuzzleCategory,
  PuzzleDifficulty,
  PuzzlePoolItem,
  PuzzleSideToMove,
  RedeemCodeDerivedStatus,
  RedeemCodeRecord,
} from '../types/admin';

const DAY_MS = 86_400_000;
// Unambiguous alphabet excluding 0, O, 1, I
export const REDEEM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export interface EntitlementExtensionResult {
  startsAt: number;
  endsAt: number;
  isStacked: boolean;
  addedDays: number;
}

/**
 * Computes new entitlement start/end timestamps.
 * If the user already has an active unexpired membership, stacks after currentExpiresAt.
 */
export function calculateEntitlementExtension(
  currentExpiresAt: number | null | undefined,
  durationDays: number,
  now: number = Date.now(),
): EntitlementExtensionResult {
  const safeDays = Math.max(1, Math.min(36500, Math.floor(durationDays)));
  const hasActive = typeof currentExpiresAt === 'number' && currentExpiresAt > now;
  const startsAt = hasActive ? currentExpiresAt : now;
  const endsAt = startsAt + safeDays * DAY_MS;
  return {
    startsAt,
    endsAt,
    isStacked: hasActive,
    addedDays: safeDays,
  };
}

export interface AdminGrantPreviewResult {
  mode: 'already_lifetime' | 'grant_lifetime' | 'stack' | 'upgrade_carryover' | 'activate';
  endsAt: number | null;
  addedDays: number | null;
  carryoverDays: number;
}

/**
 * Mirrors backend `grant_user_entitlement` stacking, lifetime guard, and 50% member->member_yearly carryover.
 */
export function calculateAdminGrantPreview(
  currentPlanCode: 'free' | 'member' | 'member_yearly',
  currentExpiresAt: number | null | undefined,
  targetPlanCode: 'member' | 'member_yearly',
  durationDays: number | null,
  now: number = Date.now(),
): AdminGrantPreviewResult {
  const isCurrentLifetime =
    currentPlanCode !== 'free' && (currentExpiresAt === null || currentExpiresAt === undefined);
  const blockedByLifetime =
    isCurrentLifetime && (currentPlanCode === 'member_yearly' || currentPlanCode === targetPlanCode);

  if (blockedByLifetime) {
    return {
      mode: 'already_lifetime',
      endsAt: null,
      addedDays: null,
      carryoverDays: 0,
    };
  }

  if (durationDays === null) {
    return {
      mode: 'grant_lifetime',
      endsAt: null,
      addedDays: null,
      carryoverDays: 0,
    };
  }

  const safeDays = Math.max(1, Math.min(36500, Math.floor(durationDays)));
  const hasActiveExpiry = typeof currentExpiresAt === 'number' && currentExpiresAt > now;

  if (hasActiveExpiry && currentPlanCode === targetPlanCode) {
    return {
      mode: 'stack',
      endsAt: currentExpiresAt + safeDays * DAY_MS,
      addedDays: safeDays,
      carryoverDays: 0,
    };
  }

  if (hasActiveExpiry && currentPlanCode === 'member' && targetPlanCode === 'member_yearly') {
    const halfMs = Math.floor((currentExpiresAt - now) / 2);
    const carryoverDays = Math.floor(halfMs / DAY_MS);
    return {
      mode: 'upgrade_carryover',
      endsAt: now + halfMs + safeDays * DAY_MS,
      addedDays: safeDays,
      carryoverDays,
    };
  }

  return {
    mode: 'activate',
    endsAt: now + safeDays * DAY_MS,
    addedDays: safeDays,
    carryoverDays: 0,
  };
}

/**
 * Normalizes user-entered redeem code string into canonical uppercase XQX-XXXX-XXXX-XXXX format.
 */
export function normalizeRedeemCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = cleaned.startsWith('XQX') ? cleaned.slice(3) : cleaned;
  if (body.length !== 12) {
    return raw.trim().toUpperCase();
  }
  return `XQX-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

/**
 * Generates a single formatted redeem code using unambiguous characters.
 */
export function generateRedeemCodeString(rng: () => number = Math.random): string {
  const seg = () => {
    let out = '';
    for (let i = 0; i < 4; i++) {
      const idx = Math.floor(rng() * REDEEM_ALPHABET.length);
      out += REDEEM_ALPHABET[idx];
    }
    return out;
  };
  return `XQX-${seg()}-${seg()}-${seg()}`;
}

/**
 * Derives display/operational status of a redeem code record.
 */
export function getRedeemCodeStatus(
  code: RedeemCodeRecord,
  now: number = Date.now(),
): RedeemCodeDerivedStatus {
  if (code.revokedAt) return 'revoked';
  if (code.usedCount >= code.maxUses) return 'exhausted';
  if (code.expiresAt !== null && code.expiresAt <= now) return 'expired';
  return 'active';
}

/**
 * Aggregates flat redeem code records by batch with usage totals and completion rate.
 */
export function aggregateCodeBatches(
  codes: RedeemCodeRecord[],
  now: number = Date.now(),
): BatchSummary[] {
  const map = new Map<string, BatchSummary>();
  for (const c of codes) {
    const status = getRedeemCodeStatus(c, now);
    const activeCap = c.revokedAt ? c.usedCount : c.maxUses;
    const isUnused = c.usedCount === 0 ? 1 : 0;
    const isRevoked = status === 'revoked' ? 1 : 0;
    const isExpired = status === 'expired' ? 1 : 0;
    const existing = map.get(c.batch);
    if (!existing) {
      map.set(c.batch, {
        batch: c.batch,
        planCode: c.planCode,
        codeCount: 1,
        unusedCount: isUnused,
        revokedCount: isRevoked,
        expiredCount: isExpired,
        totalUsed: c.usedCount,
        totalCapacity: c.maxUses,
        activeCapacity: activeCap,
        ratePercent: activeCap > 0 ? Math.round((c.usedCount / activeCap) * 1000) / 10 : 0,
        durationDays: c.durationDays,
        latestCreatedAt: c.createdAt,
        expiresAt: c.expiresAt,
      });
    } else {
      existing.codeCount += 1;
      existing.unusedCount = (existing.unusedCount ?? 0) + isUnused;
      existing.revokedCount = (existing.revokedCount ?? 0) + isRevoked;
      existing.expiredCount = (existing.expiredCount ?? 0) + isExpired;
      existing.totalUsed += c.usedCount;
      existing.totalCapacity += c.maxUses;
      existing.activeCapacity = (existing.activeCapacity ?? 0) + activeCap;
      const denom = existing.activeCapacity || 0;
      existing.ratePercent = denom > 0 ? Math.round((existing.totalUsed / denom) * 1000) / 10 : 0;
      if (c.createdAt > existing.latestCreatedAt) {
        existing.latestCreatedAt = c.createdAt;
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.latestCreatedAt - a.latestCreatedAt);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds UTF-8 BOM CSV content for generated plaintext redeem codes.
 */
export function buildCodesCsv(params: {
  codes: string[];
  batch: string;
  durationDays: number;
  maxUses: number;
  expiresAt: number | null;
}): string {
  const header = ['code', 'batch', 'durationDays', 'maxUses', 'expiresAt'].join(',');
  const expText = params.expiresAt ? new Date(params.expiresAt).toISOString() : 'never';
  const rows = params.codes.map((code) =>
    [
      escapeCsvCell(code),
      escapeCsvCell(params.batch),
      escapeCsvCell(params.durationDays),
      escapeCsvCell(params.maxUses),
      escapeCsvCell(expText),
    ].join(','),
  );
  return `\uFEFF${header}\n${rows.join('\n')}`;
}

/**
 * Classifies audit actions into normal / sensitive / anomaly severity buckets.
 */
export function classifyAuditRisk(action: string): AuditRiskLevel {
  const a = action.toLowerCase();
  if (
    a.includes('failed') ||
    a.includes('locked') ||
    a.includes('brute') ||
    a.includes('denied') ||
    a.includes('invalid')
  ) {
    return 'anomaly';
  }
  // "unbanned" contains "ban", and "soft_deleted" contains "deleted".
  if (a.includes('unban') || a.includes('soft_delet')) {
    return 'normal';
  }
  if (
    a.includes('ban') ||
    a.includes('revoke') ||
    a.includes('hard_delete') ||
    a.includes('kick') ||
    a.includes('logout_all') ||
    a.includes('deleted')
  ) {
    return 'sensitive';
  }
  return 'normal';
}

export function classifyAuditCategory(action: string): Exclude<AuditCategory, 'all'> {
  const a = action.toLowerCase();
  if (a.includes('login') || a.includes('logout') || a.includes('ip_locked') || a.includes('auth')) {
    return 'auth';
  }
  if (a.includes('entitlement') || a.includes('member')) {
    return 'entitlement';
  }
  if (
    a.startsWith('billing.') ||
    a.startsWith('plans.') ||
    a.startsWith('mobile_points_config.') ||
    a.startsWith('affiliates.') ||
    a.startsWith('credits.') ||
    a.includes('coupon') ||
    a.includes('sku') ||
    a.includes('order') ||
    a.includes('commission')
  ) {
    return 'billing';
  }
  if (a.includes('ban') || a.includes('unban') || a.includes('session') || a.includes('kick')) {
    return 'risk';
  }
  if (a.includes('redeem') || a.includes('code')) {
    return 'redeem';
  }
  if (
    a.startsWith('messages.') ||
    a.includes('campaign') ||
    a.includes('reminder') ||
    a.includes('direct_sent')
  ) {
    return 'messages';
  }
  if (
    a.includes('content') ||
    a.includes('pack') ||
    a.includes('puzzle') ||
    a.includes('daily_puzzle')
  ) {
    return 'content';
  }
  return 'sync';
}

export function filterAuditLogs(
  logs: AuditLogEntry[],
  opts: {
    category: AuditCategory;
    query: string;
    anomaliesOnly: boolean;
  },
): AuditLogEntry[] {
  const q = opts.query.trim().toLowerCase();
  return logs.filter((entry) => {
    const risk = classifyAuditRisk(entry.action);
    if (opts.anomaliesOnly && risk === 'normal') {
      return false;
    }
    if (opts.category !== 'all' && classifyAuditCategory(entry.action) !== opts.category) {
      return false;
    }
    if (!q) return true;
    const ip = (entry.ip || String(entry.detail?.clientIp || '')).toLowerCase();
    const detailStr = JSON.stringify(entry.detail || {}).toLowerCase();
    return (
      entry.action.toLowerCase().includes(q) ||
      entry.actor.toLowerCase().includes(q) ||
      (entry.userId || '').toLowerCase().includes(q) ||
      ip.includes(q) ||
      detailStr.includes(q) ||
      String(entry.id).includes(q)
    );
  });
}

/**
 * Returns the last 6 characters of an entity ID required to confirm hard deletion.
 */
export function getHardDeleteConfirmToken(entityId: string): string {
  const trimmed = entityId.trim();
  if (trimmed.length <= 6) return trimmed;
  return trimmed.slice(-6);
}

/**
 * Deterministic 32-bit FNV-1a hash helper for puzzle fingerprinting and seeded rotation.
 */
export function fnv1aHashHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Computes a canonical fingerprint from FEN placement + solutionIccs moves for deduplication.
 */
export function computePuzzleFingerprint(fen: string, solutionIccs: string[]): string {
  const normalizedFen = fen.trim().split(/\s+/).slice(0, 2).join(' ');
  const normalizedMoves = solutionIccs.map((m) => m.trim().toLowerCase()).filter(Boolean).join(',');
  const raw = `${normalizedFen}|${normalizedMoves}`;
  return `fp_${fnv1aHashHex(raw)}${fnv1aHashHex(raw.split('').reverse().join(''))}`;
}

/**
 * Returns today's date in YYYY-MM-DD formatted strictly in UTC+8 (Asia/Shanghai).
 */
export function getTodayIsoUtc8(now: number = Date.now()): string {
  const utc8Ms = now + 8 * 3_600_000;
  return new Date(utc8Ms).toISOString().slice(0, 10);
}

/**
 * Adds deltaDays to a YYYY-MM-DD date string without local timezone drift.
 */
export function addDaysToIsoDate(baseIso: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso.trim());
  const baseMs = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : Date.now() + 8 * 3_600_000;
  return new Date(baseMs + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Converts YYYY-MM-DD into a deterministic UTC day index since 2025-01-01.
 */
export function dateToDayIndex(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return Math.floor((Date.now() + 8 * 3_600_000) / DAY_MS);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month, day);
  const epochMs = Date.UTC(2025, 0, 1);
  return Math.max(0, Math.floor((utcMs - epochMs) / DAY_MS));
}

const CLIENT_FALLBACK_PUZZLES: Array<{
  id: string;
  title: string;
  category: PuzzleCategory;
  difficulty: PuzzleDifficulty;
  stars: number;
  fen: string;
  sideToMove: PuzzleSideToMove;
  solutionIccs: string[];
  hint: string;
  sourceLabel: string;
}> = [
  {
    id: 'client_builtin_01',
    title: '双车错杀',
    category: 'tactics',
    difficulty: '基础',
    stars: 2,
    fen: '3ak4/4a4/9/2R6/9/9/9/9/3R5/4K4 w - - 0 1',
    sideToMove: 'red',
    solutionIccs: ['c6c9'],
    hint: '前车底线叫杀，后车配合绝杀。',
    sourceLabel: '默认题库',
  },
];

/**
 * Resolves GET /v1/content/daily-puzzle?date=YYYY-MM-DD with two-tier hit priority:
 * 1. Override: If a published entry exists in dailyPuzzles for `dateStr`, return it immediately.
 * 2. Pool Rotation: Deterministic seeded order over enabled pool items (`dayIndex % enabledPool.length`).
 * 3. Client Fallback: Built-in dailyPuzzles.ts fallback when cloud pool has 0 enabled puzzles.
 */
export function resolveDailyPuzzleForDate(
  dateStr: string,
  pool: PuzzlePoolItem[],
  overrides: DailyPuzzleOverride[],
  seed = 'xqx-daily-pool-seed-2026',
): DailyPuzzleResolution {
  const cleanDate = dateStr.trim();
  const dayIndex = dateToDayIndex(cleanDate);
  const enabledPool = pool.filter((p) => p.enabled);

  // Tier 1: Check date-specific override (status === 'published')
  const matchedOverride = overrides.find(
    (o) => o.puzzleDate === cleanDate && o.status === 'published',
  );
  if (matchedOverride) {
    return {
      date: cleanDate,
      hitSource: 'override',
      algorithmSeed: seed,
      dayIndex,
      poolSlotIndex: null,
      enabledPoolSize: enabledPool.length,
      puzzle: {
        id: matchedOverride.id,
        title: matchedOverride.title,
        category: matchedOverride.category,
        difficulty: matchedOverride.difficulty,
        stars: matchedOverride.stars,
        fen: matchedOverride.fen,
        sideToMove: matchedOverride.sideToMove,
        solutionIccs: [...matchedOverride.solutionIccs],
        hint: matchedOverride.hint || '',
        sourceLabel: matchedOverride.sourceLabel || '节日/赛事指定特辑',
        theme: matchedOverride.theme ?? null,
        themeScope: matchedOverride.themeScope ?? 'translated_only',
        badge: matchedOverride.badge ?? null,
        eggNote: matchedOverride.eggNote ?? null,
        stampText: matchedOverride.stampText ?? null,
      },
    };
  }

  // Tier 2: Deterministic rotation from undated enabled puzzle pool
  if (enabledPool.length > 0) {
    const shuffled = [...enabledPool].sort((a, b) => {
      const ha = fnv1aHashHex(`${seed}:${a.fingerprint || a.id}`);
      const hb = fnv1aHashHex(`${seed}:${b.fingerprint || b.id}`);
      return ha.localeCompare(hb);
    });
    const slotIndex = dayIndex % shuffled.length;
    const picked = shuffled[slotIndex];
    return {
      date: cleanDate,
      hitSource: 'pool_rotation',
      algorithmSeed: seed,
      dayIndex,
      poolSlotIndex: slotIndex,
      enabledPoolSize: enabledPool.length,
      puzzle: {
        id: picked.id,
        title: picked.title,
        category: picked.category,
        difficulty: picked.difficulty,
        stars: picked.stars,
        fen: picked.fen,
        sideToMove: picked.sideToMove,
        solutionIccs: [...picked.solutionIccs],
        hint: picked.hint || '',
        sourceLabel: picked.sourceLabel || '云端自动轮播题库池',
        theme: picked.theme ?? null,
        themeScope: picked.themeScope ?? 'translated_only',
        badge: picked.badge ?? null,
        eggNote: picked.eggNote ?? null,
        stampText: picked.stampText ?? null,
      },
    };
  }

  // Tier 3: Client offline fallback
  const fb = CLIENT_FALLBACK_PUZZLES[dayIndex % CLIENT_FALLBACK_PUZZLES.length];
  return {
    date: cleanDate,
    hitSource: 'client_fallback',
    algorithmSeed: seed,
    dayIndex,
    poolSlotIndex: null,
    enabledPoolSize: 0,
    puzzle: { ...fb, solutionIccs: [...fb.solutionIccs] },
  };
}

export interface ParsedPgnGameEntry {
  title: string;
  redPlayer: string;
  blackPlayer: string;
  event: string;
  result: string;
  opening: string;
  pgnText: string;
  fingerprint: string;
}

/**
 * Splits multi-game PGN text into individual games, extracting headers and deterministic fingerprint.
 */
export function splitMultiGamePgn(rawText: string): ParsedPgnGameEntry[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Split whenever a new [Event "..."] or [Game "..."] header block starts after non-header move text
  const chunks: string[] = [];
  const lines = normalized.split('\n');
  let current: string[] = [];
  let seenMovesInCurrent = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const isHeader = /^\[([A-Za-z0-9_]+)\s+"(.*)"\]$/.test(trimmed);
    if (isHeader && seenMovesInCurrent && current.length > 0) {
      chunks.push(current.join('\n').trim());
      current = [line];
      seenMovesInCurrent = false;
    } else {
      current.push(line);
      if (trimmed && !isHeader) {
        seenMovesInCurrent = true;
      }
    }
  }
  if (current.length > 0) {
    chunks.push(current.join('\n').trim());
  }

  return chunks
    .filter((chunk) => chunk.length > 0)
    .map((chunk, idx) => {
      const headers: Record<string, string> = {};
      const headerRegex = /^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]$/gm;
      let match: RegExpExecArray | null;
      while ((match = headerRegex.exec(chunk)) !== null) {
        headers[match[1].toLowerCase()] = match[2].trim();
      }
      const event = headers.event || '';
      const redPlayer = headers.red || '';
      const blackPlayer = headers.black || '';
      const result = headers.result || '*';
      const opening = headers.opening || '';
      const title =
        headers.title ||
        (redPlayer && blackPlayer
          ? `${redPlayer} 先${result === '1-0' ? '胜' : result === '0-1' ? '负' : '和'} ${blackPlayer}`
          : event || `精选导入对局 #${idx + 1}`);
      const cleanMovesBody = chunk
        .replace(/^\[[^\]]*\]\s*$/gm, '')
        .replace(/\s+/g, ' ')
        .trim();
      const fpSource = `${redPlayer}|${blackPlayer}|${headers.fen || 'start'}|${cleanMovesBody}`;
      const fingerprint = `pgn_${fnv1aHashHex(fpSource)}${fnv1aHashHex(cleanMovesBody || chunk)}`;
      return {
        title,
        redPlayer,
        blackPlayer,
        event,
        result,
        opening,
        pgnText: chunk,
        fingerprint,
      };
    });
}
