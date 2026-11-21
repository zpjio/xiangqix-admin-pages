import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REDEEM_ALPHABET,
  aggregateCodeBatches,
  buildCodesCsv,
  calculateEntitlementExtension,
  classifyAuditRisk,
  filterAuditLogs,
  generateRedeemCodeString,
  getHardDeleteConfirmToken,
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
  assert.equal(classifyAuditRisk('sync.hard_deleted'), 'sensitive');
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

test('MockAdminApiClient keeps overview game count and user sync bytes consistent on delete', async () => {
  const { MockAdminApiClient } = await import('../services/adminApi');
  const client = new MockAdminApiClient();
  client.resetSandbox();

  const beforeOv = await client.getOverview();
  const { users: beforeUsers } = await client.getUsers({});
  const sumUserGames = beforeUsers.reduce((acc, u) => acc + u.syncedGamesCount, 0);
  assert.equal(beforeOv.totalSyncedGames, sumUserGames);

  const targetUser = beforeUsers[0];
  await client.deleteSyncRecord(
    targetUser.userId,
    'game',
    'game_20261120_a8f92c',
    true,
  );

  const afterOv = await client.getOverview();
  assert.equal(afterOv.totalSyncedGames, beforeOv.totalSyncedGames - 1);
  assert.equal(afterOv.totalSyncStorageBytes < beforeOv.totalSyncStorageBytes, true);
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


