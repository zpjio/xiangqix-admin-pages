import { computePuzzleFingerprint, getTodayIsoUtc8, splitMultiGamePgn } from '../lib/adminLogic';
import type {
  AdminFeatures,
  AdminUserSummary,
  AuditLogEntry,
  ContentPack,
  ContentPackGame,
  DailyPuzzleOverride,
  PuzzlePoolItem,
  RedeemCodeRecord,
  RedemptionRecord,
  SyncRecordDetail,
  UserEntitlement,
  UserSession,
} from '../types/admin';

const HOUR = 3_600_000;
const DAY = 86_400_000;

export interface MockState {
  accessMode: 'public' | 'loopback';
  wxConfigured: boolean;
  smtpConfigured: boolean;
  features: AdminFeatures;
  users: (AdminUserSummary & { syncSeq: number })[];
  entitlementsByUser: Record<string, UserEntitlement[]>;
  sessionsByUser: Record<string, UserSession[]>;
  codes: RedeemCodeRecord[];
  // Map of sha256(code) -> codeId for realistic mock /v1/redeem verification
  codeHashIndex: Record<string, string>;
  // Seed demo plaintext hint strictly for local sandbox lookup
  seedPlaintextMap: Record<string, string>;
  redemptions: RedemptionRecord[];
  syncRecords: SyncRecordDetail[];
  auditLogs: AuditLogEntry[];
  contentPacks: ContentPack[];
  packGamesByPackId: Record<string, ContentPackGame[]>;
  puzzlePool: PuzzlePoolItem[];
  dailyPuzzles: DailyPuzzleOverride[];
  nextAuditId: number;
  failedLoginAttempts: number;
  lockedUntil: number | null;
}

export function createInitialMockState(now = Date.now()): MockState {
  const users: (AdminUserSummary & { syncSeq: number })[] = [
    {
      userId: 'u-9f3a81c0-4b21-4e7d-a108-7c1e9f204a01',
      nickname: '清风弈客',
      identities: [
        { provider: 'weapp', providerUid: 'oXQX_6kP9vL2mW8rQ1nT4xY7' },
        { provider: 'email', providerUid: 'qingfeng@xiangqix.cn' },
      ],
      planCode: 'member',
      planExpiresAt: now + 214 * DAY,
      syncedGamesCount: 1284,
      totalSyncBytes: 6_842_310,
      activeDevicesCount: 3,
      status: 'active',
      createdAt: now - 196 * DAY,
      syncSeq: 4821,
    },
    {
      userId: 'u-72d4b5e8-19c2-48a1-9f30-2d8a6c119b02',
      nickname: '松柏残局社',
      identities: [{ provider: 'email', providerUid: 'songbai.club@foxmail.com' }],
      planCode: 'member',
      planExpiresAt: now + 4 * DAY, // Expiring soon (<= 7 days)
      syncedGamesCount: 412,
      totalSyncBytes: 2_318_940,
      activeDevicesCount: 2,
      status: 'active',
      createdAt: now - 118 * DAY,
      syncSeq: 1940,
    },
    {
      userId: 'u-38e10a4c-8d95-4c63-b7e2-5a9c1f083c03',
      nickname: '楚河书生',
      identities: [{ provider: 'weapp', providerUid: 'oXQX_9mN4pR7wK2jH5sV8dB1' }],
      planCode: 'free',
      planExpiresAt: null,
      syncedGamesCount: 38,
      totalSyncBytes: 184_520,
      activeDevicesCount: 1,
      status: 'active',
      createdAt: now - 42 * DAY,
      syncSeq: 215,
    },
    {
      userId: 'u-c605f912-3a7e-40b4-8c19-9e4b2d770d04',
      nickname: '岭南炮王',
      identities: [
        { provider: 'weapp', providerUid: 'oXQX_3tF8zC1qM6vL9xK2pE5' },
        { provider: 'apple', providerUid: '001482.e9a4c710f28b.1842' },
      ],
      planCode: 'member',
      planExpiresAt: now + 358 * DAY,
      syncedGamesCount: 2650,
      totalSyncBytes: 14_920_480,
      activeDevicesCount: 2,
      status: 'active',
      createdAt: now - 310 * DAY,
      syncSeq: 9104,
    },
    {
      userId: 'u-51b8d307-6f12-45e9-a4c0-1b7f8e334e05',
      nickname: '自动化脚本测试号09',
      identities: [{ provider: 'email', providerUid: 'bot-scrape09@temp-mail.io' }],
      planCode: 'free',
      planExpiresAt: null,
      syncedGamesCount: 4,
      totalSyncBytes: 12_880,
      activeDevicesCount: 0,
      status: 'banned',
      createdAt: now - 14 * DAY,
      syncSeq: 19,
    },
    {
      userId: 'u-a492c618-2e04-4d87-b3a6-8f5e0c217f06',
      nickname: '江南听雨',
      identities: [{ provider: 'email', providerUid: 'tingyu.chess@163.com' }],
      planCode: 'free',
      planExpiresAt: now - 11 * DAY,
      syncedGamesCount: 92,
      totalSyncBytes: 512_640,
      activeDevicesCount: 1,
      status: 'active',
      createdAt: now - 85 * DAY,
      syncSeq: 407,
    },
  ];

  const entitlementsByUser: Record<string, UserEntitlement[]> = {
    [users[0].userId]: [
      {
        id: 'ent_88412a',
        planCode: 'member',
        source: 'redeem_code',
        sourceRef: 'earlybird-202605',
        startsAt: now - 151 * DAY,
        endsAt: now + 214 * DAY,
        active: true,
      },
      {
        id: 'ent_70129b',
        planCode: 'member',
        source: 'admin_grant',
        sourceRef: '内测棋友首月答谢',
        startsAt: now - 181 * DAY,
        endsAt: now - 151 * DAY,
        active: false,
      },
    ],
    [users[1].userId]: [
      {
        id: 'ent_91204c',
        planCode: 'member',
        source: 'admin_grant',
        sourceRef: '棋社团购季卡开通',
        startsAt: now - 86 * DAY,
        endsAt: now + 4 * DAY,
        active: true,
      },
    ],
    [users[3].userId]: [
      {
        id: 'ent_95031d',
        planCode: 'member',
        source: 'redeem_code',
        sourceRef: 'autumn-pro-202610',
        startsAt: now - 7 * DAY,
        endsAt: now + 358 * DAY,
        active: true,
      },
    ],
    [users[5].userId]: [
      {
        id: 'ent_81022e',
        planCode: 'member',
        source: 'redeem_code',
        sourceRef: 'trial-30d-202608',
        startsAt: now - 41 * DAY,
        endsAt: now - 11 * DAY,
        active: false,
      },
    ],
  };

  const sessionsByUser: Record<string, UserSession[]> = {
    [users[0].userId]: [
      {
        sessionId: 'sess_mac_01a8',
        deviceName: 'MacBook Pro 14 (M3 Pro)',
        platform: 'desktop',
        appVersion: '2.4.1',
        lastSeenAt: now - 12 * 60_000,
        ip: '116.231.48.92',
      },
      {
        sessionId: 'sess_wx_02b9',
        deviceName: 'iPhone 16 Pro · 微信小程序',
        platform: 'weapp',
        appVersion: '2.4.0',
        lastSeenAt: now - 2 * HOUR,
        ip: '116.231.48.92',
      },
      {
        sessionId: 'sess_h5_03c4',
        deviceName: 'iPad Air · Safari H5',
        platform: 'h5',
        appVersion: '2.4.1',
        lastSeenAt: now - 5 * HOUR,
        ip: '183.192.14.201',
      },
    ],
    [users[1].userId]: [
      {
        sessionId: 'sess_win_11f2',
        deviceName: 'ThinkPad X1 Carbon (Win11)',
        platform: 'desktop',
        appVersion: '2.4.1',
        lastSeenAt: now - 40 * 60_000,
        ip: '58.246.121.18',
      },
      {
        sessionId: 'sess_wx_12g7',
        deviceName: 'Mate 60 Pro · 微信小程序',
        platform: 'weapp',
        appVersion: '2.4.0',
        lastSeenAt: now - 7 * HOUR,
        ip: '58.246.121.18',
      },
    ],
    [users[2].userId]: [
      {
        sessionId: 'sess_wx_21h5',
        deviceName: '小米 15 · 微信小程序',
        platform: 'weapp',
        appVersion: '2.4.0',
        lastSeenAt: now - 3 * HOUR,
        ip: '113.87.164.77',
      },
    ],
    [users[3].userId]: [
      {
        sessionId: 'sess_mac_31j9',
        deviceName: 'Mac Studio (macOS 15)',
        platform: 'desktop',
        appVersion: '2.4.1',
        lastSeenAt: now - 5 * 60_000,
        ip: '120.230.91.44',
      },
      {
        sessionId: 'sess_h5_32k1',
        deviceName: 'iPhone 15 · 移动端复盘',
        platform: 'h5',
        appVersion: '2.4.1',
        lastSeenAt: now - 14 * HOUR,
        ip: '120.230.91.44',
      },
    ],
    [users[4].userId]: [],
    [users[5].userId]: [
      {
        sessionId: 'sess_win_51m3',
        deviceName: 'Surface Laptop 6 (Win11)',
        platform: 'desktop',
        appVersion: '2.3.9',
        lastSeenAt: now - 19 * HOUR,
        ip: '115.204.62.139',
      },
    ],
  };

  const codes: RedeemCodeRecord[] = [
    {
      id: 'rc_2611_a01',
      batch: 'earlybird-202611',
      planCode: 'member',
      durationDays: 365,
      usedCount: 1,
      maxUses: 1,
      expiresAt: now + 90 * DAY,
      createdAt: now - 2 * DAY,
    },
    {
      id: 'rc_2611_a02',
      batch: 'earlybird-202611',
      planCode: 'member',
      durationDays: 365,
      usedCount: 0,
      maxUses: 1,
      expiresAt: now + 90 * DAY,
      createdAt: now - 2 * DAY,
    },
    {
      id: 'rc_2611_a03',
      batch: 'earlybird-202611',
      planCode: 'member',
      durationDays: 365,
      usedCount: 0,
      maxUses: 1,
      expiresAt: now + 90 * DAY,
      createdAt: now - 2 * DAY,
    },
    {
      id: 'rc_2610_b01',
      batch: 'autumn-pro-202610',
      planCode: 'member',
      durationDays: 365,
      usedCount: 1,
      maxUses: 1,
      expiresAt: null,
      createdAt: now - 18 * DAY,
    },
    {
      id: 'rc_2610_b02',
      batch: 'autumn-pro-202610',
      planCode: 'member',
      durationDays: 365,
      usedCount: 1,
      maxUses: 1,
      expiresAt: null,
      createdAt: now - 18 * DAY,
    },
    {
      id: 'rc_2609_c01',
      batch: 'club-q3-promo',
      planCode: 'member',
      durationDays: 90,
      usedCount: 6,
      maxUses: 10,
      expiresAt: now + 30 * DAY,
      createdAt: now - 40 * DAY,
    },
  ];

  const redemptions: RedemptionRecord[] = [
    {
      id: 'red_01',
      userId: users[3].userId,
      nickname: users[3].nickname,
      batch: 'autumn-pro-202610',
      codeId: 'rc_2610_b01',
      redeemedAt: now - 7 * DAY,
      durationDays: 365,
    },
    {
      id: 'red_02',
      userId: users[0].userId,
      nickname: users[0].nickname,
      batch: 'earlybird-202611',
      codeId: 'rc_2611_a01',
      redeemedAt: now - 36 * HOUR,
      durationDays: 365,
    },
    {
      id: 'red_03',
      userId: users[1].userId,
      nickname: users[1].nickname,
      batch: 'club-q3-promo',
      codeId: 'rc_2609_c01',
      redeemedAt: now - 12 * DAY,
      durationDays: 90,
    },
  ];

  const syncRecords: SyncRecordDetail[] = [
    {
      userId: users[0].userId,
      nickname: users[0].nickname,
      entityType: 'game',
      entityId: 'game_20261120_a8f92c',
      titlePreview: '中炮过河车对屏风马平炮兑车 · 个人拆解谱',
      fingerprint: 'sha256:9c8e21a4f7d0b312',
      serverVersion: 4821,
      payloadBytes: 4286,
      deviceId: 'mac-m3pro-01a8',
      updatedAt: now - 25 * 60_000,
      deleted: false,
      payload: {
        event: '象棋X 个人布局专题拆解',
        red: '清风弈客',
        black: '玄冥棋士',
        result: '1-0',
        opening: '中炮过河车对屏风马',
        pgn: `[Event "象棋X 个人布局专题拆解"]
[Site "上海 · 桌面工作台"]
[Date "2026.11.20"]
[Red "清风弈客"]
[Black "玄冥棋士"]
[Result "1-0"]

1. h2e2 {炮二平五} h9g7 {马8进7}
2. h0g2 {马二进三} i9h9 {车9平8}
3. i0h0 {车一平二} b9c7 {马2进3}
4. c3c4 {兵七进一} c6c5 {卒7进1}
5. h0h6 {车二进六} h7i7 {炮8平9}
6. h6g6 {车二平三} h9h2 {车8进7}`,
      },
    },
    {
      userId: users[3].userId,
      nickname: users[3].nickname,
      entityType: 'game',
      entityId: 'game_20261119_7d4e11',
      titlePreview: '仙人指路对卒底炮 · 粤沪快棋赛复盘',
      fingerprint: 'sha256:41f0b8c32a99e710',
      serverVersion: 9104,
      payloadBytes: 3610,
      deviceId: 'mac-studio-31j9',
      updatedAt: now - 3 * HOUR,
      deleted: false,
      payload: {
        event: '粤沪棋友邀请赛第 3 轮',
        red: '岭南炮王',
        black: '姑苏棋隐',
        result: '1/2-1/2',
        opening: '仙人指路对卒底炮',
        pgn: `[Event "粤沪棋友邀请赛第 3 轮"]
[Site "广州"]
[Date "2026.11.19"]
[Red "岭南炮王"]
[Black "姑苏棋隐"]
[Result "1/2-1/2"]

1. c3c4 {兵七进一} b7c7 {炮2平3}
2. h2e2 {炮二平五} h9g7 {马8进7}
3. h0g2 {马二进三} i9h9 {车9平8}
4. i0h0 {车一平二} g9e7 {象7进5}
5. b0c2 {马八进七} c7c3 {炮3进4}`,
      },
    },
    {
      userId: users[1].userId,
      nickname: users[1].nickname,
      entityType: 'game',
      entityId: 'game_20261118_c90b4f',
      titlePreview: '残局诊断异常样例（含损坏 FEN 测试）',
      fingerprint: 'sha256:ee1049c7a12f009b',
      serverVersion: 1938,
      payloadBytes: 942,
      deviceId: 'win-x1c-11f2',
      updatedAt: now - 16 * HOUR,
      deleted: false,
      payload: {
        event: '历史导入残局谱',
        red: '松柏残局社',
        black: '古谱残局',
        fen: '4k4/9/9/9/corrupted-rank/9/9/9/9/4K4 w - - 0 1',
        pgn: `[Event "历史导入残局谱"]\n[FEN "4k4/9/9/9/corrupted-rank/9/9/9/9/4K4 w - - 0 1"]\n1. e0e1`,
      },
    },
    {
      userId: users[0].userId,
      nickname: users[0].nickname,
      entityType: 'folder',
      entityId: 'fld_opening_pfm_01',
      titlePreview: '专题夹 · 屏风马双炮过河精编 (46 局)',
      fingerprint: 'sha256:7ab31c09d55e1204',
      serverVersion: 4815,
      payloadBytes: 1280,
      deviceId: 'mac-m3pro-01a8',
      updatedAt: now - 1 * DAY,
      deleted: false,
      payload: {
        name: '屏风马双炮过河精编',
        parentId: null,
        sortOrder: 1,
        gameIds: ['game_20261120_a8f92c', 'game_20261114_3c8a10'],
      },
    },
    {
      userId: users[2].userId,
      nickname: users[2].nickname,
      entityType: 'mistake_card',
      entityId: 'mk_endgame_2091d8',
      titlePreview: '错题卡 · 马炮残局漏算抽车 (-480 cp)',
      fingerprint: 'sha256:54d20e88b31a7c99',
      serverVersion: 215,
      payloadBytes: 1856,
      deviceId: 'weapp-mi15-21h5',
      updatedAt: now - 2 * DAY,
      deleted: false,
      payload: {
        fen: '3ak4/4a4/4b4/9/6n2/9/9/4B4/4A4/3AKC3 w - - 0 1',
        blunderMove: 'f0f4',
        bestMove: 'f0d0',
        evalDropCp: -480,
        reviewIntervalDays: 3,
      },
    },
    {
      userId: users[5].userId,
      nickname: users[5].nickname,
      entityType: 'pref',
      entityId: 'pref_workspace_ui',
      titlePreview: '客户端偏好 · 夜案黑金主题与语音播报',
      fingerprint: 'sha256:19a7c2f0e84d6631',
      serverVersion: 407,
      payloadBytes: 640,
      deviceId: 'win-sl6-51m3',
      updatedAt: now - 4 * DAY,
      deleted: false,
      payload: {
        theme: 'dark-obsidian',
        boardWood: 'rosewood',
        voiceMoveReadout: true,
        engineThreads: 4,
      },
    },
    {
      userId: users[0].userId,
      nickname: users[0].nickname,
      entityType: 'bookmark',
      entityId: 'bm_deleted_tomb99',
      titlePreview: '已删除收藏 · 早期草稿局面书签',
      fingerprint: 'sha256:0000000000000000',
      serverVersion: 4790,
      payloadBytes: 128,
      deviceId: 'mac-m3pro-01a8',
      updatedAt: now - 5 * DAY,
      deleted: true,
      payload: {
        tombstone: true,
        deletedBy: 'client_sync',
      },
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 1048,
      createdAt: now - 18 * 60_000,
      actor: 'anonymous',
      action: 'admin.ip_locked',
      userId: null,
      ip: '185.220.101.47',
      detail: {
        reason: '5 consecutive failed token verifications',
        freezeMinutes: 30,
        redisKey: 'xqx:admin:lock:185.220.101.47',
      },
    },
    {
      id: 1047,
      createdAt: now - 19 * 60_000,
      actor: 'anonymous',
      action: 'admin.login_failed',
      userId: null,
      ip: '185.220.101.47',
      detail: { attempt: 5, maxAttempts: 5, userAgent: 'curl/8.7.1' },
    },
    {
      id: 1046,
      createdAt: now - 2 * HOUR,
      actor: 'admin',
      action: 'redeem_codes.generated',
      userId: null,
      ip: '101.88.24.16',
      detail: { batch: 'earlybird-202611', count: 3, durationDays: 365, maxUses: 1 },
    },
    {
      id: 1045,
      createdAt: now - 6 * HOUR,
      actor: 'admin',
      action: 'user.banned',
      userId: users[4].userId,
      ip: '101.88.24.16',
      detail: { prevStatus: 'active', nextStatus: 'banned', revokedSessions: 2, reason: '高频抓取接口异常' },
    },
    {
      id: 1044,
      createdAt: now - 18 * HOUR,
      actor: 'user',
      action: 'redeem.succeeded',
      userId: users[0].userId,
      ip: '116.231.48.92',
      detail: { batch: 'earlybird-202611', codeId: 'rc_2611_a01', durationDays: 365 },
    },
    {
      id: 1043,
      createdAt: now - 28 * HOUR,
      actor: 'admin',
      action: 'entitlement.granted',
      userId: users[1].userId,
      ip: '101.88.24.16',
      detail: { planCode: 'member', durationDays: 90, note: '棋社团购季卡开通' },
    },
    {
      id: 1042,
      createdAt: now - 2 * DAY,
      actor: 'admin',
      action: 'session.kicked',
      userId: users[3].userId,
      ip: '101.88.24.16',
      detail: { sessionId: 'sess_old_99a1', deviceName: '旧版测试机' },
    },
    {
      id: 1041,
      createdAt: now - 3 * DAY,
      actor: 'admin',
      action: 'sync.soft_deleted',
      userId: users[0].userId,
      ip: '101.88.24.16',
      detail: { entityType: 'bookmark', entityId: 'bm_deleted_tomb99', hard: false },
    },
    {
      id: 1040,
      createdAt: now - 4 * DAY,
      actor: 'admin',
      action: 'admin.login_success',
      userId: null,
      ip: '101.88.24.16',
      detail: { accessMode: 'public', sessionTtlHours: 12 },
    },
  ];

  const pack1SamplePgn = `[Event "橘中秘 · 顺炮直车对横车"]
[Red "橘中秘古谱"]
[Black "顺炮应对谱"]
[Result "1-0"]
[Opening "中炮对顺炮"]
1. h2e2 h7e7 2. h0g2 h9g7 3. i0h0 i9h9 4. g3g4 c6c5 5. h0h4

[Event "橘中秘 · 顺炮横车对直车弃马十三着"]
[Red "橘中秘古谱"]
[Black "古谱防御方"]
[Result "1-0"]
[Opening "顺炮横车破直车"]
1. h2e2 h7e7 2. h0g2 h9g7 3. i0i1 a9a8 4. i1d1 a8d8 5. d1d7`;

  const pack2SamplePgn = `[Event "梅花谱 · 屏风马破当头炮第一局"]
[Red "当头炮方"]
[Black "王再越 · 屏风马"]
[Result "0-1"]
[Opening "中炮对屏风马"]
1. h2e2 h9g7 2. h0g2 b9c7 3. i0h0 i9h9 4. c3c4 c6c5 5. b0c2`;

  const pack1Parsed = splitMultiGamePgn(pack1SamplePgn);
  const pack2Parsed = splitMultiGamePgn(pack2SamplePgn);

  const packGamesByPackId: Record<string, ContentPackGame[]> = {
    pack_juzhongmi_2026: pack1Parsed.map((g, idx) => ({
      id: `pg_jzm_${idx + 1}`,
      packId: 'pack_juzhongmi_2026',
      sortOrder: idx + 1,
      title: g.title,
      redPlayer: g.redPlayer,
      blackPlayer: g.blackPlayer,
      event: g.event,
      result: g.result,
      opening: g.opening,
      pgnText: g.pgnText,
      fingerprint: g.fingerprint,
      createdAt: now - (20 - idx) * DAY,
    })),
    pack_meihuapu_2026: pack2Parsed.map((g, idx) => ({
      id: `pg_mhp_${idx + 1}`,
      packId: 'pack_meihuapu_2026',
      sortOrder: idx + 1,
      title: g.title,
      redPlayer: g.redPlayer,
      blackPlayer: g.blackPlayer,
      event: g.event,
      result: g.result,
      opening: g.opening,
      pgnText: g.pgnText,
      fingerprint: g.fingerprint,
      createdAt: now - 14 * DAY,
    })),
    pack_national_rapid_2026: [],
  };

  const contentPacks: ContentPack[] = [
    {
      id: 'pack_juzhongmi_2026',
      slug: 'classic-juzhongmi-selected',
      title: '橘中秘 · 全局得先与弃子攻杀精编',
      subtitle: '明代朱晋桢传世古谱 · 顺炮与列手炮攻杀典范',
      description: '收录《橘中秘》顺炮直车对横车、弃马十三着等核心全局谱，客户端支持按需增量拉取与本地解谱复盘。',
      category: 'classic',
      tier: 'free',
      version: 3,
      gamesCount: packGamesByPackId.pack_juzhongmi_2026.length,
      status: 'published',
      tags: ['橘中秘', '顺炮', '古谱攻杀'],
      publishedAt: now - 15 * DAY,
      updatedAt: now - 2 * DAY,
      createdAt: now - 25 * DAY,
    },
    {
      id: 'pack_meihuapu_2026',
      slug: 'classic-meihuapu-screen-horse',
      title: '梅花谱 · 屏风马破当头炮深度精解',
      subtitle: '清代王再越著 · 柔克刚防守反击体系',
      description: '系统拆解屏风马双炮过河、左马盘河等经典应着，适合进阶棋友专项研习中局反先技战术。',
      category: 'opening',
      tier: 'member',
      version: 2,
      gamesCount: packGamesByPackId.pack_meihuapu_2026.length,
      status: 'published',
      tags: ['梅花谱', '屏风马', '会员专享'],
      publishedAt: now - 10 * DAY,
      updatedAt: now - 5 * DAY,
      createdAt: now - 18 * DAY,
    },
    {
      id: 'pack_national_rapid_2026',
      slug: 'tournament-2026-autumn-rapid',
      title: '2026 全国象棋大师快棋锦标赛精选集',
      subtitle: '待导入终审 PGN 棋谱后上线',
      description: '汇集本年度甲级联赛及快棋锦标赛高水平对抗，正在整理终局杀法注释。',
      category: 'tournament',
      tier: 'member',
      version: 1,
      gamesCount: 0,
      status: 'draft',
      tags: ['大师赛', '快棋', '2026赛季'],
      publishedAt: null,
      updatedAt: now - 1 * DAY,
      createdAt: now - 3 * DAY,
    },
  ];

  const rawPoolSeeds: Array<Omit<PuzzlePoolItem, 'id' | 'fingerprint' | 'createdAt'>> = [
    {
      title: '古谱名局 · 双车错底线绝杀',
      category: 'tactics',
      difficulty: '基础',
      stars: 2,
      fen: '3ak4/4a4/9/2R6/9/9/9/9/3R5/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['c6c9'],
      hint: '观察黑方双士阻塞肋道，红前车直插底线成杀。',
      sourceLabel: '象棋X基础杀法题库',
      enabled: true,
    },
    {
      title: '实战巧杀 · 铁门栓中路破城',
      category: 'tactics',
      difficulty: '基础',
      stars: 2,
      fen: '3ak4/4a4/9/9/9/9/9/4C4/3R5/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['d1d9'],
      hint: '中炮镇守五路，红车直沉底线形成铁门栓。',
      sourceLabel: '象棋X实战杀法精粹',
      enabled: true,
    },
    {
      title: '中局战术 · 卧槽马挂角催杀',
      category: 'tactics',
      difficulty: '进阶',
      stars: 3,
      fen: '3k5/4a4/9/3N5/9/9/9/9/9/3RK4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['d6c8'],
      hint: '红车占领四路肋道，跃马卧槽令黑将无路可逃。',
      sourceLabel: '适情雅趣 · 卷一',
      enabled: true,
    },
    {
      title: '古谱残局 · 重炮一线连杀',
      category: 'ancient',
      difficulty: '进阶',
      stars: 3,
      fen: '4k4/4a4/9/9/9/9/4C4/9/2C6/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['c1e1'],
      hint: '后炮平中借前炮作炮架，双炮重叠成杀。',
      sourceLabel: '橘中秘 · 残局谱',
      enabled: true,
    },
    {
      title: '马后炮精要 · 进车锁喉成杀',
      category: 'endgame',
      difficulty: '高难',
      stars: 4,
      fen: '4k4/9/4N4/9/9/9/9/4C4/3R5/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['d1d9'],
      hint: '心窝马控住黑将左右两侧，红车沉底绝杀。',
      sourceLabel: '百局象棋谱精编',
      enabled: true,
    },
    {
      title: '海底捞月 · 沉底车胁士绝杀',
      category: 'endgame',
      difficulty: '高难',
      stars: 4,
      fen: '3ak4/9/4K4/9/9/9/9/9/5R3/9 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['f1f9'],
      hint: '红帅占中助阵，六路车直驱九路底线。',
      sourceLabel: '渊深海阔残局选',
      enabled: true,
    },
    {
      title: '侧面虎杀法 · 进车卡位绝杀',
      category: 'tactics',
      difficulty: '进阶',
      stars: 3,
      fen: '4k4/4a4/4K4/9/9/9/9/9/3R5/9 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['d1d9'],
      hint: '借帅力封锁五路，红车沉底一击制胜。',
      sourceLabel: '烂柯神机题库池',
      enabled: true,
    },
    {
      title: '八角马定式 · 跃马挂角锁将',
      category: 'ancient',
      difficulty: '宗师',
      stars: 5,
      fen: '4k4/4a4/9/4N4/9/9/9/9/5R3/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['e6c7'],
      hint: '跃马三路挂角，与六路车配合形成八角马定式杀。',
      sourceLabel: '梦入神机 · 校订卷',
      enabled: false,
    },
  ];

  const puzzlePool: PuzzlePoolItem[] = rawPoolSeeds.map((item, idx) => ({
    ...item,
    id: `pool_2026_${String(idx + 1).padStart(3, '0')}`,
    fingerprint: computePuzzleFingerprint(item.fen, item.solutionIccs),
    createdAt: now - (30 - idx) * DAY,
  }));

  const todayIso = getTodayIsoUtc8(now);
  const dailyPuzzles: DailyPuzzleOverride[] = [
    {
      id: 'dp_override_national_day',
      puzzleDate: '2026-10-01',
      title: '国庆特辑 · 七星聚会经典选段',
      category: 'ancient',
      difficulty: '宗师',
      stars: 5,
      fen: '3ak4/4a4/9/2R6/9/9/9/4C4/3R5/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['c6c9'],
      hint: '国庆特别插播名局：前车沉底破士叫杀。',
      sourceLabel: '四大名局 · 国庆特别排期',
      status: 'published',
      updatedAt: now - 3 * DAY,
    },
    {
      id: 'dp_override_tournament_draft',
      puzzleDate: todayIso,
      title: '大师邀请赛休赛日特辑（草稿待审）',
      category: 'tactics',
      difficulty: '高难',
      stars: 4,
      fen: '4k4/9/4N4/9/9/9/9/4C4/3R5/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['d1d9'],
      hint: '当前为草稿态，不会覆盖今日自动轮播题库池；切换为「已发布」后立即插播生效。',
      sourceLabel: '2026大师赛专题组',
      status: 'draft',
      updatedAt: now - 4 * HOUR,
    },
  ];

  return {
    accessMode: 'public',
    wxConfigured: true,
    smtpConfigured: true,
    features: {
      syncEnabled: true,
      weappLoginEnabled: true,
      qrWeappLoginEnabled: true,
      emailLoginEnabled: true,
      redeemUiEnabled: true,
    },
    users,
    entitlementsByUser,
    sessionsByUser,
    codes,
    codeHashIndex: {},
    seedPlaintextMap: {
      'XQX-DEMO-2611-A002': 'rc_2611_a02',
      'XQX-DEMO-2611-A003': 'rc_2611_a03',
      'XQX-CLUB-2609-C001': 'rc_2609_c01',
    },
    redemptions,
    syncRecords,
    auditLogs,
    contentPacks,
    packGamesByPackId,
    puzzlePool,
    dailyPuzzles,
    nextAuditId: 1049,
    failedLoginAttempts: 0,
    lockedUntil: null,
  };
}
