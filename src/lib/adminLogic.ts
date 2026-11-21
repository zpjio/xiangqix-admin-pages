import type {
  AuditCategory,
  AuditLogEntry,
  AuditRiskLevel,
  BatchSummary,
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
 * Aggregates flat redeem code records by batch with usage totals and completion rate.
 */
export function aggregateCodeBatches(codes: RedeemCodeRecord[]): BatchSummary[] {
  const map = new Map<string, BatchSummary>();
  for (const c of codes) {
    const existing = map.get(c.batch);
    if (!existing) {
      map.set(c.batch, {
        batch: c.batch,
        codeCount: 1,
        totalUsed: c.usedCount,
        totalCapacity: c.maxUses,
        ratePercent: c.maxUses > 0 ? Math.round((c.usedCount / c.maxUses) * 1000) / 10 : 0,
        durationDays: c.durationDays,
        latestCreatedAt: c.createdAt,
        expiresAt: c.expiresAt,
      });
    } else {
      existing.codeCount += 1;
      existing.totalUsed += c.usedCount;
      existing.totalCapacity += c.maxUses;
      existing.ratePercent =
        existing.totalCapacity > 0
          ? Math.round((existing.totalUsed / existing.totalCapacity) * 1000) / 10
          : 0;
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
  if (
    a.includes('ban') ||
    a.includes('revoke') ||
    a.includes('hard_delete') ||
    a.includes('kick') ||
    a.includes('logout_all')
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
  if (a.includes('ban') || a.includes('unban') || a.includes('session') || a.includes('kick')) {
    return 'risk';
  }
  if (a.includes('redeem') || a.includes('code')) {
    return 'redeem';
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
