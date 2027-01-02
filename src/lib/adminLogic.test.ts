import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REDEEM_ALPHABET,
  aggregateCodeBatches,
  buildCodesCsv,
  calculateAdminGrantPreview,
  calculateEntitlementExtension,
  classifyAuditCategory,
  classifyAuditRisk,
  filterAuditLogs,
  generateRedeemCodeString,
  getHardDeleteConfirmToken,
  getRedeemCodeStatus,
  normalizeRedeemCode,
} from './adminLogic';
import type { AuditLogEntry, RedeemCodeRecord } from '../types/admin';

test('calculateEntitlementExtension starts from now for free or expired user', () => {
  const now = Date.UTC(2026, 10, 21, 12, 0, 0);
  const resFree = calculateEntitlementExtension(null, 30, now);
  assert.equal(resFree.isStacked, false);
  assert.equal(resFree.startsAt, now);
  assert.equal(resFree.endsAt, now + 30 * 86_400_000);

  const resExpired = calculateEntitlementExtension(now - 10_000, 90, now);
  assert.equal(resExpired.isStacked, false);
  assert.equal(resExpired.startsAt, now);
  assert.equal(resExpired.endsAt, now + 90 * 86_400_000);
});

test('calculateEntitlementExtension stacks after active expiry for existing member', () => {
  const now = Date.UTC(2026, 10, 21, 12, 0, 0);
  const activeExpiry = now + 15 * 86_400_000;
  const res = calculateEntitlementExtension(activeExpiry, 365, now);
  assert.equal(res.isStacked, true);
  assert.equal(res.startsAt, activeExpiry);
  assert.equal(res.endsAt, activeExpiry + 365 * 86_400_000);
});

test('generateRedeemCodeString produces canonical XQX-XXXX-XXXX-XXXX without ambiguous chars', () => {
  for (let i = 0; i < 40; i++) {
    const code = generateRedeemCodeString();
    assert.match(code, /^XQX-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const body = code.slice(4).replace(/-/g, '');
    for (const ch of body) {
      assert.equal(REDEEM_ALPHABET.includes(ch), true, `Unexpected char: ${ch}`);
      assert.equal('01IO'.includes(ch), false, `Ambiguous char found: ${ch}`);
    }
  }
});

test('normalizeRedeemCode cleans spacing, dashes, and lowercase input', () => {
  assert.equal(normalizeRedeemCode('xqx abcd efgh 2345'), 'XQX-ABCD-EFGH-2345');
  assert.equal(normalizeRedeemCode('  23456789abcd '), 'XQX-2345-6789-ABCD');
});

test('aggregateCodeBatches summarizes totals and redemption rate accurately', () => {
  const codes: RedeemCodeRecord[] = [
    {
      id: 'rc_1',
      batch: 'earlybird-202611',
      planCode: 'member',
      durationDays: 365,
      usedCount: 1,
      maxUses: 1,
      expiresAt: null,
      createdAt: 1000,
    },
    {
      id: 'rc_2',
      batch: 'earlybird-202611',
      planCode: 'member',
      durationDays: 365,
      usedCount: 0,
      maxUses: 1,
      expiresAt: null,
      createdAt: 2000,
    },
    {
      id: 'rc_3',
      batch: 'club-event',
      planCode: 'member',
      durationDays: 90,
      usedCount: 3,
      maxUses: 5,
      expiresAt: null,
      createdAt: 3000,
    },
  ];
  const batches = aggregateCodeBatches(codes);
  assert.equal(batches.length, 2);
  assert.equal(batches[0].batch, 'club-event');
  assert.equal(batches[0].ratePercent, 60);
  assert.equal(batches[1].batch, 'earlybird-202611');
  assert.equal(batches[1].codeCount, 2);
  assert.equal(batches[1].totalUsed, 1);
  assert.equal(batches[1].ratePercent, 50);
});

test('buildCodesCsv includes UTF-8 BOM and safely escapes batch commas', () => {
  const csv = buildCodesCsv({
    codes: ['XQX-2345-6789-ABCD'],
    batch: 'vip,2026',
    durationDays: 365,
    maxUses: 1,
    expiresAt: null,
  });
  assert.equal(csv.startsWith('\uFEFFcode,batch,durationDays,maxUses,expiresAt\n'), true);
  assert.equal(csv.includes('XQX-2345-6789-ABCD,"vip,2026",365,1,never'), true);
});

test('classifyAuditRisk and filterAuditLogs separate normal, sensitive, and anomaly events', () => {
  assert.equal(classifyAuditRisk('admin.login_failed'), 'anomaly');
  assert.equal(classifyAuditRisk('admin.ip_locked'), 'anomaly');
  assert.equal(classifyAuditRisk('user.banned'), 'sensitive');
  assert.equal(classifyAuditRisk('user.unbanned'), 'normal');
  assert.equal(classifyAuditRisk('sync.hard_deleted'), 'sensitive');
  assert.equal(classifyAuditRisk('sync.soft_deleted'), 'normal');
  assert.equal(classifyAuditRisk('content.pack_deleted'), 'sensitive');
  assert.equal(classifyAuditRisk('entitlement.granted'), 'normal');

  const logs: AuditLogEntry[] = [
    {
      id: 1,
      createdAt: 100,
      actor: 'admin',
      action: 'admin.login_failed',
      userId: null,
      ip: '203.0.113.45',
      detail: { attempts: 5 },
    },
    {
      id: 2,
      createdAt: 200,
      actor: 'admin',
      action: 'entitlement.granted',
      userId: 'usr-1001',
      ip: '10.0.0.1',
      detail: { durationDays: 365 },
    },
    {
      id: 3,
      createdAt: 300,
      actor: 'admin',
      action: 'user.banned',
      userId: 'usr-1002',
      ip: '10.0.0.1',
      detail: { reason: 'abuse' },
    },
  ];

  const anomalies = filterAuditLogs(logs, {
    category: 'all',
    query: '',
    anomaliesOnly: true,
  });
  assert.deepEqual(
    anomalies.map((l) => l.id),
    [1, 3],
  );

  const byIp = filterAuditLogs(logs, {
    category: 'all',
    query: '203.0.113.45',
    anomaliesOnly: false,
  });
  assert.deepEqual(
    byIp.map((l) => l.id),
    [1],
  );
});

test('getHardDeleteConfirmToken returns last 6 characters', () => {
  assert.equal(getHardDeleteConfirmToken('game_20261121_a8f92c'), 'a8f92c');
  assert.equal(getHardDeleteConfirmToken('short'), 'short');
});


test('dropdownUtils skips disabled options and computes viewport-safe placement', async () => {
  const {
    computeDropdownPlacement,
    findBoundaryEnabledOptionIndex,
    findNextEnabledOptionIndex,
  } = await import('./dropdownUtils');

  const opts = [
    { label: '全部类型' },
    { label: '棋谱', disabled: true },
    { label: '专题夹' },
    { label: '收藏', disabled: true },
  ];

  assert.equal(findNextEnabledOptionIndex(opts, 0, 1), 2);
  assert.equal(findNextEnabledOptionIndex(opts, 2, 1), 0);
  assert.equal(findNextEnabledOptionIndex(opts, 0, -1), 2);
  assert.equal(findBoundaryEnabledOptionIndex(opts, 'first'), 0);
  assert.equal(findBoundaryEnabledOptionIndex(opts, 'last'), 2);

  // Near bottom -> flips upward
  const upward = computeDropdownPlacement({
    triggerRect: { top: 680, bottom: 720, left: 20, right: 200, width: 180 },
    viewport: { width: 375, height: 812 },
    minMenuWidth: 224,
  });
  assert.equal(upward.placement, 'top');
  assert.equal(upward.minWidth, 224);
  assert.equal(upward.left, 20);

  // Near right edge -> clamped inside viewport
  const clampedRight = computeDropdownPlacement({
    triggerRect: { top: 100, bottom: 140, left: 260, right: 360, width: 100 },
    viewport: { width: 375, height: 812 },
    minMenuWidth: 220,
  });
  assert.equal(clampedRight.placement, 'bottom');
  assert.equal(clampedRight.left, 375 - 220 - 12);
});

test('resolveDailyPuzzleForDate implements 2-tier priority (holiday override > deterministic pool rotation > client fallback)', async () => {
  const { computePuzzleFingerprint, resolveDailyPuzzleForDate } = await import('./adminLogic');
  const pool = [
    {
      id: 'pool_1',
      title: '轮播题A',
      category: 'tactics' as const,
      difficulty: '基础' as const,
      stars: 2,
      fen: '3ak4/4a4/9/2R6/9/9/9/9/3R5/4K4 w - - 0 1',
      sideToMove: 'red' as const,
      solutionIccs: ['c6c9'],
      hint: '',
      sourceLabel: '池A',
      enabled: true,
      fingerprint: computePuzzleFingerprint('3ak4/4a4/9/2R6/9/9/9/9/3R5/4K4 w - - 0 1', ['c6c9']),
      createdAt: 1000,
    },
    {
      id: 'pool_2',
      title: '轮播题B',
      category: 'endgame' as const,
      difficulty: '进阶' as const,
      stars: 3,
      fen: '3ak4/4a4/9/9/9/9/9/4C4/3R5/4K4 w - - 0 1',
      sideToMove: 'red' as const,
      solutionIccs: ['d1d9'],
      hint: '',
      sourceLabel: '池B',
      enabled: true,
      fingerprint: computePuzzleFingerprint('3ak4/4a4/9/9/9/9/9/4C4/3R5/4K4 w - - 0 1', ['d1d9']),
      createdAt: 2000,
    },
  ];

  const overrides = [
    {
      id: 'ov_oct1',
      puzzleDate: '2026-10-01',
      title: '国庆特别插播题',
      category: 'ancient' as const,
      difficulty: '宗师' as const,
      stars: 5,
      fen: '4k4/4a4/9/9/9/9/4C4/9/2C6/4K4 w - - 0 1',
      sideToMove: 'red' as const,
      solutionIccs: ['c1e1'],
      hint: '重炮杀',
      sourceLabel: '国庆特辑',
      theme: 'festival_red' as const,
      themeScope: 'translated_only' as const,
      badge: '国庆特辑',
      stampText: '庆',
      eggNote: '山河锦绣，妙手连珠。',
      status: 'published' as const,
      updatedAt: 3000,
    },
    {
      id: 'ov_draft',
      puzzleDate: '2026-10-02',
      title: '未发布草稿题',
      category: 'tactics' as const,
      difficulty: '高难' as const,
      stars: 4,
      fen: '4k4/4a4/9/9/9/9/4C4/9/2C6/4K4 w - - 0 1',
      sideToMove: 'red' as const,
      solutionIccs: ['c1e1'],
      hint: '',
      sourceLabel: '',
      status: 'draft' as const,
      updatedAt: 3000,
    },
  ];

  // 1. Published override wins on 2026-10-01
  const hitOverride = resolveDailyPuzzleForDate('2026-10-01', pool, overrides);
  assert.equal(hitOverride.hitSource, 'override');
  assert.equal(hitOverride.puzzle.title, '国庆特别插播题');
  assert.equal(hitOverride.puzzle.theme, 'festival_red');
  assert.equal(hitOverride.puzzle.themeScope, 'translated_only');
  assert.equal(hitOverride.puzzle.badge, '国庆特辑');
  assert.equal(hitOverride.puzzle.stampText, '庆');
  assert.equal(hitOverride.puzzle.eggNote, '山河锦绣，妙手连珠。');

  // 2. Draft override on 2026-10-02 is ignored; falls through to deterministic pool rotation
  const hitOct2 = resolveDailyPuzzleForDate('2026-10-02', pool, overrides);
  const hitOct2Repeat = resolveDailyPuzzleForDate('2026-10-02', pool, overrides);
  assert.equal(hitOct2.hitSource, 'pool_rotation');
  assert.equal(hitOct2.puzzle.id, hitOct2Repeat.puzzle.id);

  // Consecutive days rotate across the enabled pool slots
  const hitOct3 = resolveDailyPuzzleForDate('2026-10-03', pool, overrides);
  assert.equal(hitOct3.hitSource, 'pool_rotation');
  assert.notEqual(hitOct2.puzzle.id, hitOct3.puzzle.id);

  // 3. When all pool puzzles are disabled, falls back to client built-in dailyPuzzles.ts
  const disabledPool = pool.map((p) => ({ ...p, enabled: false }));
  const hitFallback = resolveDailyPuzzleForDate('2026-10-04', disabledPool, overrides);
  assert.equal(hitFallback.hitSource, 'client_fallback');
});

test('computePuzzleFingerprint and splitMultiGamePgn deduplicate puzzles and multi-game PGN blocks deterministically', async () => {
  const { computePuzzleFingerprint, splitMultiGamePgn } = await import('./adminLogic');

  const fp1 = computePuzzleFingerprint('3ak4/4a4/9/2R6/9/9/9/9/3R5/4K4 w - - 0 1', ['c6c9']);
  const fp2 = computePuzzleFingerprint('  3ak4/4a4/9/2R6/9/9/9/9/3R5/4K4  w - - 0 5 ', [' C6C9 ']);
  const fp3 = computePuzzleFingerprint('3ak4/4a4/9/2R6/9/9/9/9/4R4/4K4 w - - 0 1', ['c6c9']);
  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);

  const multiPgn = `[Event "测试第一局"]\n[Red "甲"]\n[Black "乙"]\n[Result "1-0"]\n1. h2e2 h7e7\n\n[Event "测试第二局"]\n[Red "丙"]\n[Black "丁"]\n[Result "0-1"]\n1. g3g4 c6c5`;
  const games = splitMultiGamePgn(multiPgn);
  assert.equal(games.length, 2);
  assert.equal(games[0].redPlayer, '甲');
  assert.equal(games[1].blackPlayer, '丁');
  assert.notEqual(games[0].fingerprint, games[1].fingerprint);
});

test('getTodayIsoUtc8 and addDaysToIsoDate handle UTC midnight and leap-year boundaries strictly in UTC+8', async () => {
  const { addDaysToIsoDate, getTodayIsoUtc8 } = await import('./adminLogic');

  // 2026-10-01 17:30 UTC is already 2026-10-02 01:30 in Asia/Shanghai (UTC+8)
  const utcLateEvening = Date.UTC(2026, 9, 1, 17, 30, 0);
  assert.equal(getTodayIsoUtc8(utcLateEvening), '2026-10-02');

  // 2026-10-01 15:59 UTC is still 2026-10-01 23:59 in UTC+8
  const utcJustBeforeMidnightUtc8 = Date.UTC(2026, 9, 1, 15, 59, 0);
  assert.equal(getTodayIsoUtc8(utcJustBeforeMidnightUtc8), '2026-10-01');

  // Leap-year and month rollovers
  assert.equal(addDaysToIsoDate('2028-02-28', 1), '2028-02-29');
  assert.equal(addDaysToIsoDate('2028-02-28', 2), '2028-03-01');
  assert.equal(addDaysToIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToIsoDate('2026-01-01', -1), '2025-12-31');
});




test('getRedeemCodeStatus prioritizes revoked > exhausted > expired > active', () => {
  const now = 1_700_000_000_000;
  const base: RedeemCodeRecord = {
    id: 'c1',
    batch: 'test',
    planCode: 'member',
    durationDays: 30,
    usedCount: 0,
    maxUses: 1,
    expiresAt: now + 10_000,
    revokedAt: null,
    createdAt: now - 10_000,
  };
  assert.equal(getRedeemCodeStatus(base, now), 'active');
  assert.equal(getRedeemCodeStatus({ ...base, expiresAt: now - 1 }, now), 'expired');
  assert.equal(getRedeemCodeStatus({ ...base, usedCount: 1 }, now), 'exhausted');
  assert.equal(getRedeemCodeStatus({ ...base, revokedAt: now - 5 }, now), 'revoked');
});

test('calculateAdminGrantPreview guards lifetime members and computes upgrade carryover', () => {
  const now = 1_700_000_000_000;
  const dayMs = 86_400_000;

  // Existing lifetime member_yearly cannot be extended
  const blocked = calculateAdminGrantPreview('member_yearly', null, 'member_yearly', 365, now);
  assert.equal(blocked.mode, 'already_lifetime');

  // Granting lifetime to a free user
  const life = calculateAdminGrantPreview('free', null, 'member_yearly', null, now);
  assert.equal(life.mode, 'grant_lifetime');
  assert.equal(life.endsAt, null);

  // Same-tier stacking
  const stack = calculateAdminGrantPreview('member', now + 10 * dayMs, 'member', 30, now);
  assert.equal(stack.mode, 'stack');
  assert.equal(stack.endsAt, now + 40 * dayMs);

  // Cross-tier upgrade member -> member_yearly carries over 50% remaining days
  const upgrade = calculateAdminGrantPreview('member', now + 20 * dayMs, 'member_yearly', 365, now);
  assert.equal(upgrade.mode, 'upgrade_carryover');
  assert.equal(upgrade.carryoverDays, 10);
  assert.equal(upgrade.endsAt, now + 375 * dayMs);
});

test('classifyAuditCategory routes billing, messages, content, auth, risk, redeem, entitlement, and sync accurately', () => {
  assert.equal(classifyAuditCategory('admin.login_failed'), 'auth');
  assert.equal(classifyAuditCategory('entitlement.granted'), 'entitlement');
  assert.equal(classifyAuditCategory('billing.sku_updated'), 'billing');
  assert.equal(classifyAuditCategory('billing.coupon_created'), 'billing');
  assert.equal(classifyAuditCategory('plans.updated'), 'billing');
  assert.equal(classifyAuditCategory('mobile_points_config.updated'), 'billing');
  assert.equal(classifyAuditCategory('affiliates.commission_updated'), 'billing');
  assert.equal(classifyAuditCategory('credits.adjusted'), 'billing');
  assert.equal(classifyAuditCategory('user.banned'), 'risk');
  assert.equal(classifyAuditCategory('session.kicked'), 'risk');
  assert.equal(classifyAuditCategory('redeem_code.revoked'), 'redeem');
  assert.equal(classifyAuditCategory('messages.campaign_created'), 'messages');
  assert.equal(classifyAuditCategory('messages.expiry_reminders_run'), 'messages');
  assert.equal(classifyAuditCategory('content.pack_created'), 'content');
  assert.equal(classifyAuditCategory('sync.hard_deleted'), 'sync');
});
