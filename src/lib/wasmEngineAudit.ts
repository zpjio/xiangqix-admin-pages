/**
 * Browser WASM Engine Deep Quality Audit service for XiangqiX Admin.
 *
 * - Persists `.wasm` and optional `.xqnn` binaries in browser IndexedDB
 *   (`xiangqix_admin_wasm_cache`) for instant reload readiness.
 * - Reuses `xiangqix-mobile`'s existing engine artifact (`weapp-mvp-i32` ABI v5)
 *   and `xiangqix-server`'s `/v1/download/xqnn/v6_0_small/xiangqix_v6_0_small.xqnn`
 *   weight proxy (with SHA-256 verification), while also supporting authenticated
 *   `/v1/admin/assets/engine.wasm` and local file overrides for private weights.
 * - Runs all MultiPV=2 searches inside `xiangqiAuditWorker.ts` off the main thread.
 * - Evaluates puzzles for Cook (faster mate), best-move divergence, multi-solution
 *   ambiguity, weak tactical advantage, and anti-trap sanity issues.
 */

import { getStoredSessionToken } from '../services/adminApi';
import type {
  AuditWorkerRequest,
  AuditWorkerResponse,
  WasmSearchEnvelope,
  WasmSearchLine,
} from '../workers/xiangqiAuditWorker';

export type AuditSeverity = 'pass' | 'warn' | 'high';

export type AuditIssueCode =
  | 'cook_mate_in_1'
  | 'mate_move_mismatch'
  | 'solution_blunder'
  | 'anti_trap_bad_move_wins'
  | 'best_move_differs'
  | 'multi_solution_mate'
  | 'multi_solution_cp'
  | 'weak_tactic_eval'
  | 'search_error';

export interface AuditIssue {
  code: AuditIssueCode;
  severity: 'warn' | 'high';
  title: string;
  detail: string;
}

export interface AuditPuzzleTarget {
  itemKey: string;
  title: string;
  kind: string;
  fen: string;
  solutionIccs: string[];
  meta?: Record<string, unknown>;
}

export interface AuditSearchBudget {
  depth: number;
  movetimeMs: number;
  nodes: number;
  multipv: number;
  skill: number;
}

export interface PuzzleAuditReport {
  itemKey: string;
  title: string;
  severity: AuditSeverity;
  issues: AuditIssue[];
  expectedFirstMove: string;
  engineBestMove: string | null;
  scoreCp: number | null;
  mateIn: number | null;
  secondMove: string | null;
  secondScoreCp: number | null;
  secondMateIn: number | null;
  depth: number;
  elapsedMs: number;
  nnue: boolean;
}

export type WasmEnginePhase = 'idle' | 'loading' | 'ready' | 'error';

export interface WasmEngineStatus {
  phase: WasmEnginePhase;
  abiVersion: number | null;
  nnueLoaded: boolean;
  wasmName: string | null;
  wasmSize: number;
  nnueName: string | null;
  nnueSize: number;
  error: string | null;
  hydratedFromCache: boolean;
}

export const SINGLE_AUDIT_BUDGET: AuditSearchBudget = {
  depth: 10,
  movetimeMs: 450,
  nodes: 120_000,
  multipv: 2,
  skill: 20,
};

export const BATCH_AUDIT_BUDGET: AuditSearchBudget = {
  depth: 10,
  movetimeMs: 350,
  nodes: 100_000,
  multipv: 2,
  skill: 20,
};

export const SMALL_BATCH_AUTO_AUDIT_LIMIT = 20;

const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
const BASE_URL = (metaEnv?.BASE_URL || '/admin/').replace(/\/?$/, '/');

// Pinned default NNUE weight shared with `xiangqix-mobile/engine.lock.json` (`v6_0_small`).
const PINNED_MOBILE_NNUE = {
  url: '/v1/download/xqnn/v6_0_small/xiangqix_v6_0_small.xqnn',
  file: 'xiangqix_v6_0_small.xqnn',
  bytes: 2074060,
  sha256: '95cdd76f07c04d04777da08e558321f11e9da517e5e7648b59a79617d1e82172',
};

const ENV_WASM_URL = (metaEnv?.VITE_WASM_ENGINE_URL || '').trim();
const ENV_NNUE_URL = (metaEnv?.VITE_WASM_NNUE_URL || '').trim();

const DEFAULT_WASM_CANDIDATES: string[] = Array.from(
  new Set(
    [
      ENV_WASM_URL,
      '/v1/admin/assets/engine.wasm',
      `${BASE_URL}engine/xiangqix_engine.wasm`,
    ].filter(Boolean),
  ),
);

const DEFAULT_NNUE_URL = ENV_NNUE_URL || PINNED_MOBILE_NNUE.url;

const IDB_NAME = 'xiangqix_admin_wasm_cache';
const IDB_STORE = 'assets';
const IDB_VERSION = 1;

interface CachedAssetRecord {
  key: 'wasm' | 'nnue';
  name: string;
  bytes: ArrayBuffer;
  updatedAt: number;
}

function isWasmBinary(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 8) return false;
  const header = new Uint8Array(buf, 0, 4);
  return header[0] === 0x00 && header[1] === 0x61 && header[2] === 0x73 && header[3] === 0x6d;
}

async function computeSha256Hex(buf: ArrayBuffer): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isProtectedAdminUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('/v1/admin/')) return true;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.origin === window.location.origin && parsed.pathname.startsWith('/v1/admin/');
  } catch {
    return false;
  }
}

function buildAssetFetchInit(url: string): RequestInit {
  const headers: Record<string, string> = {};
  if (isProtectedAdminUrl(url)) {
    const token = getStoredSessionToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return {
    headers,
    cache: 'no-store',
  };
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: 'wasm' | 'nnue'): Promise<CachedAssetRecord | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as CachedAssetRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(record: CachedAssetRecord): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClearAll(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function formatEngineScore(scoreCp: number | null, mateIn: number | null): string {
  if (mateIn !== null && mateIn !== undefined) {
    return mateIn > 0 ? `杀+${mateIn}` : `被杀${mateIn}`;
  }
  if (scoreCp === null || scoreCp === undefined) return '—';
  const sign = scoreCp > 0 ? '+' : '';
  return `${sign}${scoreCp} cp`;
}

function normalizeIccs(move: string | null | undefined): string {
  return (move ?? '').trim().toLowerCase();
}

function getLineFirstMove(line: WasmSearchLine | undefined): string | null {
  if (!line || !Array.isArray(line.pv) || line.pv.length === 0) return null;
  const mv = normalizeIccs(line.pv[0]);
  return mv || null;
}

function isMateGoalPuzzle(puzzle: AuditPuzzleTarget): boolean {
  if (puzzle.kind === 'mate') return true;
  if (puzzle.kind === 'gauntlet') {
    const verifyMode = typeof puzzle.meta?.verifyMode === 'string' ? puzzle.meta.verifyMode : '';
    return verifyMode === 'mate';
  }
  return false;
}

function getAntiTrapBadMove(puzzle: AuditPuzzleTarget): string | null {
  if (puzzle.kind !== 'anti_trap') return null;
  const raw = puzzle.meta?.badMoveIccs;
  if (typeof raw !== 'string') return null;
  const norm = normalizeIccs(raw);
  return norm || null;
}

/**
 * Pure heuristic evaluator for a MultiPV=2 engine search result against
 * a training puzzle's expected first move and metadata.
 */
export function evaluateSearchOutcome(
  puzzle: AuditPuzzleTarget,
  res: WasmSearchEnvelope,
): PuzzleAuditReport {
  const expectedFirstMove = normalizeIccs(puzzle.solutionIccs[0]);
  const lines = Array.isArray(res.lines) ? res.lines : [];
  const line1 = lines[0];
  const line2 = lines[1];

  const engineBestMove = normalizeIccs(res.bestmove) || getLineFirstMove(line1);
  const scoreCp = typeof line1?.scoreCp === 'number' ? line1.scoreCp : (res.scoreCp ?? null);
  const mateIn = line1?.mateIn ?? res.mateIn ?? null;

  const secondMove = getLineFirstMove(line2);
  const secondScoreCp = typeof line2?.scoreCp === 'number' ? line2.scoreCp : null;
  const secondMateIn = line2?.mateIn ?? null;

  const expectedLine = lines.find((l) => getLineFirstMove(l) === expectedFirstMove);
  const issues: AuditIssue[] = [];

  const mateGoal = isMateGoalPuzzle(puzzle);
  const expectedIsBest = Boolean(expectedFirstMove && engineBestMove && expectedFirstMove === engineBestMove);

  // 1. Cook detection: engine finds immediate mate-in-1 on a different move while solution is multi-ply.
  if (
    mateIn === 1 &&
    engineBestMove &&
    expectedFirstMove &&
    engineBestMove !== expectedFirstMove &&
    puzzle.solutionIccs.length > 1
  ) {
    issues.push({
      code: 'cook_mate_in_1',
      severity: 'high',
      title: '疑似漏算（存在更快一步杀）',
      detail: `引擎发现 ${engineBestMove} 可直接一步绝杀，而配置正解首着为 ${expectedFirstMove}（共 ${puzzle.solutionIccs.length} 半步）。`,
    });
  }

  // 2. Mate-goal puzzle: engine finds forced mate on a different move, and expected move is not matching fast mate.
  if (
    mateGoal &&
    mateIn !== null &&
    mateIn > 0 &&
    engineBestMove &&
    expectedFirstMove &&
    !expectedIsBest &&
    issues.every((i) => i.code !== 'cook_mate_in_1')
  ) {
    const expMate = expectedLine?.mateIn ?? null;
    if (expMate === null || expMate <= 0 || expMate >= mateIn + 2) {
      issues.push({
        code: 'mate_move_mismatch',
        severity: 'high',
        title: '杀棋首着与引擎必杀不一致',
        detail: `引擎推荐 ${engineBestMove}（${formatEngineScore(scoreCp, mateIn)}），而配置首着 ${expectedFirstMove}${
          expectedLine ? ` 评分为 ${formatEngineScore(expectedLine.scoreCp, expectedLine.mateIn)}` : ' 未进入引擎前二候选'
        }。`,
      });
    }
  }

  // 3. Expected first move appears in Top-2 but is clearly losing or far worse than bestmove.
  if (expectedLine && !expectedIsBest && engineBestMove) {
    const expIsLosing =
      (expectedLine.mateIn !== null && expectedLine.mateIn < 0) ||
      (expectedLine.mateIn === null && expectedLine.scoreCp <= -150);
    const cpGap =
      mateIn === null && expectedLine.mateIn === null && scoreCp !== null
        ? scoreCp - expectedLine.scoreCp
        : 0;
    if (expIsLosing || cpGap >= 280) {
      issues.push({
        code: 'solution_blunder',
        severity: 'high',
        title: '配置首着明显劣于引擎推荐',
        detail: `配置首着 ${expectedFirstMove}（${formatEngineScore(expectedLine.scoreCp, expectedLine.mateIn)}）显著落后于引擎首着 ${engineBestMove}（${formatEngineScore(scoreCp, mateIn)}）。`,
      });
    }
  }

  // 4. Anti-trap sanity check: badMoveIccs should not be the engine's winning best move.
  const badMove = getAntiTrapBadMove(puzzle);
  if (badMove && engineBestMove && badMove === engineBestMove) {
    const badMoveWins = (mateIn !== null && mateIn > 0) || (scoreCp !== null && scoreCp >= 180);
    if (badMoveWins) {
      issues.push({
        code: 'anti_trap_bad_move_wins',
        severity: 'high',
        title: '陷阱错着（badMoveIccs）疑似为胜着',
        detail: `配置陷阱着法 ${badMove} 被引擎评为第一候选（${formatEngineScore(scoreCp, mateIn)}），请核对是否与正解填反。`,
      });
    }
  }

  // 5. General divergence warning when bestmove differs and no high issue already explained it.
  if (
    engineBestMove &&
    expectedFirstMove &&
    !expectedIsBest &&
    issues.length === 0
  ) {
    issues.push({
      code: 'best_move_differs',
      severity: 'warn',
      title: '首着与引擎最优候选不同',
      detail: `引擎首推 ${engineBestMove}（${formatEngineScore(scoreCp, mateIn)}），配置首着为 ${expectedFirstMove}${
        expectedLine ? `（第二候选，${formatEngineScore(expectedLine.scoreCp, expectedLine.mateIn)}）` : '（未进前二）'
      }。`,
    });
  }

  // 6. MultiPV=2 dual-solution detection (when expected move is bestmove, check if 2nd move is equally winning).
  if (expectedIsBest && secondMove && secondMove !== expectedFirstMove) {
    if (mateIn !== null && mateIn > 0 && secondMateIn !== null && secondMateIn > 0 && secondMateIn <= mateIn) {
      issues.push({
        code: 'multi_solution_mate',
        severity: 'warn',
        title: '疑似存在多解（双必杀首着）',
        detail: `除正解 ${expectedFirstMove}（${formatEngineScore(scoreCp, mateIn)}）外，次选 ${secondMove} 同样可必杀（${formatEngineScore(secondScoreCp, secondMateIn)}）。`,
      });
    } else if (
      mateIn === null &&
      secondMateIn === null &&
      scoreCp !== null &&
      secondScoreCp !== null &&
      scoreCp >= 180 &&
      secondScoreCp >= 150 &&
      scoreCp - secondScoreCp <= 75
    ) {
      issues.push({
        code: 'multi_solution_cp',
        severity: 'warn',
        title: '疑似多解（前二候选分差过小）',
        detail: `首着 ${expectedFirstMove}（${formatEngineScore(scoreCp, null)}）与次选 ${secondMove}（${formatEngineScore(secondScoreCp, null)}）分差仅 ${scoreCp - secondScoreCp} cp。`,
      });
    }
  }

  // 7. Weak advantage check for tactic / endgame puzzles when engine sees no clear edge.
  if (
    !mateGoal &&
    puzzle.kind !== 'opening' &&
    puzzle.kind !== 'anti_trap' &&
    mateIn === null &&
    scoreCp !== null &&
    scoreCp < 90 &&
    issues.every((i) => i.severity !== 'high')
  ) {
    issues.push({
      code: 'weak_tactic_eval',
      severity: 'warn',
      title: '战术优势偏弱，建议人工复核',
      detail: `引擎在深度 ${res.depth ?? 0} 下的最佳评分仅为 ${formatEngineScore(scoreCp, null)}，局面可能偏向均势或需更深算力。`,
    });
  }

  const severity: AuditSeverity = issues.some((i) => i.severity === 'high')
    ? 'high'
    : issues.length > 0
      ? 'warn'
      : 'pass';

  return {
    itemKey: puzzle.itemKey,
    title: puzzle.title,
    severity,
    issues,
    expectedFirstMove,
    engineBestMove,
    scoreCp,
    mateIn,
    secondMove,
    secondScoreCp,
    secondMateIn,
    depth: res.depth ?? 0,
    elapsedMs: res.elapsedMs ?? 0,
    nnue: Boolean(res.nnue),
  };
}

interface PendingCall {
  resolve: (resp: AuditWorkerResponse) => void;
  reject: (err: Error) => void;
}

class WasmAuditClient {
  private worker: Worker | null = null;
  private reqSeq = 1;
  private pending = new Map<number, PendingCall>();
  private listeners = new Set<() => void>();
  private cachedWasmBytes: ArrayBuffer | null = null;
  private cachedNnueBytes: ArrayBuffer | null = null;
  private hydratePromise: Promise<void> | null = null;
  private searchQueue: Promise<unknown> = Promise.resolve();

  private status: WasmEngineStatus = {
    phase: 'idle',
    abiVersion: null,
    nnueLoaded: false,
    wasmName: null,
    wasmSize: 0,
    nnueName: null,
    nnueSize: 0,
    error: null,
    hydratedFromCache: false,
  };

  getStatus(): WasmEngineStatus {
    return this.status;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<WasmEngineStatus>) {
    this.status = { ...this.status, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('../workers/xiangqiAuditWorker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (ev: MessageEvent<AuditWorkerResponse>) => {
      const resp = ev.data;
      const entry = this.pending.get(resp.id);
      if (!entry) return;
      this.pending.delete(resp.id);
      if (resp.ok) {
        entry.resolve(resp);
      } else {
        entry.reject(new Error(resp.error));
      }
    };
    w.onerror = (ev) => {
      const err = new Error(ev.message || 'WASM Worker 运行异常');
      for (const [, p] of this.pending) p.reject(err);
      this.pending.clear();
      this.emit({ phase: 'error', error: err.message });
    };
    this.worker = w;
    return w;
  }

  private sendRequest(req: AuditWorkerRequest): Promise<AuditWorkerResponse> {
    const worker = this.ensureWorker();
    return new Promise((resolve, reject) => {
      this.pending.set(req.id, { resolve, reject });
      worker.postMessage(req);
    });
  }

  private async initializeWorkerFromMemory(): Promise<void> {
    if (!this.cachedWasmBytes) {
      this.emit({ phase: 'idle', abiVersion: null, nnueLoaded: false, error: null });
      return;
    }
    this.emit({ phase: 'loading', error: null });
    const resp = await this.sendRequest({
      id: this.reqSeq++,
      type: 'init',
      // Pass clones so cached buffers remain reusable if the worker is aborted and restarted.
      wasmBytes: this.cachedWasmBytes.slice(0),
      nnueBytes: this.cachedNnueBytes ? this.cachedNnueBytes.slice(0) : null,
      hashMb: 16,
    });
    if (resp.ok && resp.type === 'init') {
      this.emit({
        phase: 'ready',
        abiVersion: resp.abiVersion,
        nnueLoaded: resp.nnueLoaded,
        error: null,
      });
    }
  }

  private async trySilentAutoBootstrapNnue(): Promise<void> {
    if (!DEFAULT_NNUE_URL || this.cachedNnueBytes) return;
    if (isProtectedAdminUrl(DEFAULT_NNUE_URL) && !getStoredSessionToken()) {
      return;
    }
    try {
      const nnueResp = await fetch(DEFAULT_NNUE_URL, buildAssetFetchInit(DEFAULT_NNUE_URL));
      if (!nnueResp.ok) return;
      const contentType = nnueResp.headers.get('content-type') || '';
      if (contentType.includes('text/html')) return;
      const nnueBuf = await nnueResp.arrayBuffer();
      if (nnueBuf.byteLength === 0) return;

      // Verify size & SHA-256 when pulling the pinned mobile v6_0_small weight.
      if (DEFAULT_NNUE_URL === PINNED_MOBILE_NNUE.url) {
        if (nnueBuf.byteLength !== PINNED_MOBILE_NNUE.bytes) return;
        const hash = await computeSha256Hex(nnueBuf);
        if (hash && hash !== PINNED_MOBILE_NNUE.sha256) return;
      }

      const nnueName =
        (DEFAULT_NNUE_URL.split('?')[0] || '').split('/').pop() || PINNED_MOBILE_NNUE.file;
      await this.loadNnueBytes(nnueBuf, nnueName);
    } catch {
      // Optional NNUE upgrade fails silently; WASM-HCE remains ready.
    }
  }

  private async trySilentAutoBootstrap(): Promise<void> {
    for (const candidateUrl of DEFAULT_WASM_CANDIDATES) {
      if (isProtectedAdminUrl(candidateUrl) && !getStoredSessionToken()) {
        continue;
      }
      try {
        const resp = await fetch(candidateUrl, buildAssetFetchInit(candidateUrl));
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        if (!isWasmBinary(buf)) continue;
        const inferredName =
          (candidateUrl.split('?')[0] || '').split('/').pop() || 'xiangqix_engine.wasm';
        await this.loadWasmBytes(buf, inferredName);
        await this.trySilentAutoBootstrapNnue();
        return;
      } catch {
        // Try next candidate silently.
      }
    }
  }

  /**
   * Restores previously uploaded `.wasm` and `.xqnn` binaries from IndexedDB once per session,
   * or silently bootstraps from configured/synced engine assets and the mobile NNUE weight proxy.
   */
  async hydrateFromCache(): Promise<void> {
    if (this.hydratePromise) return this.hydratePromise;
    this.hydratePromise = (async () => {
      const [wasmRec, nnueRec] = await Promise.all([idbGet('wasm'), idbGet('nnue')]);
      if (wasmRec && wasmRec.bytes.byteLength > 0 && isWasmBinary(wasmRec.bytes)) {
        this.cachedWasmBytes = wasmRec.bytes;
        this.cachedNnueBytes = nnueRec && nnueRec.bytes.byteLength > 0 ? nnueRec.bytes : null;
        this.emit({
          wasmName: wasmRec.name,
          wasmSize: wasmRec.bytes.byteLength,
          nnueName: nnueRec?.name ?? null,
          nnueSize: nnueRec?.bytes.byteLength ?? 0,
          hydratedFromCache: true,
        });
        try {
          await this.initializeWorkerFromMemory();
          if (!this.cachedNnueBytes) {
            void this.trySilentAutoBootstrapNnue();
          }
          return;
        } catch (err) {
          this.emit({
            phase: 'error',
            error: err instanceof Error ? err.message : '恢复缓存 WASM 失败',
          });
          return;
        }
      }
      await this.trySilentAutoBootstrap();
    })();
    return this.hydratePromise;
  }

  async loadWasmBytes(bytes: ArrayBuffer, name: string): Promise<void> {
    if (bytes.byteLength === 0) throw new Error('WASM 文件为空');
    if (!isWasmBinary(bytes)) {
      throw new Error('所选内容不是有效的 WebAssembly (.wasm) 二进制文件');
    }
    this.cachedWasmBytes = bytes.slice(0);
    this.emit({
      phase: 'loading',
      wasmName: name,
      wasmSize: bytes.byteLength,
      error: null,
      hydratedFromCache: false,
    });
    try {
      await this.initializeWorkerFromMemory();
      await idbPut({
        key: 'wasm',
        name,
        bytes: this.cachedWasmBytes.slice(0),
        updatedAt: Date.now(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载 WASM 失败';
      this.emit({ phase: 'error', error: msg });
      throw err;
    }
  }

  async loadNnueBytes(bytes: ArrayBuffer, name: string): Promise<void> {
    if (bytes.byteLength === 0) throw new Error('NNUE 权重文件为空');
    this.cachedNnueBytes = bytes.slice(0);
    this.emit({
      nnueName: name,
      nnueSize: bytes.byteLength,
      error: null,
    });
    await idbPut({
      key: 'nnue',
      name,
      bytes: this.cachedNnueBytes.slice(0),
      updatedAt: Date.now(),
    });
    if (this.status.phase === 'ready' && this.worker) {
      const resp = await this.sendRequest({
        id: this.reqSeq++,
        type: 'load_nnue',
        nnueBytes: this.cachedNnueBytes.slice(0),
      });
      if (resp.ok && resp.type === 'load_nnue') {
        this.emit({ nnueLoaded: resp.nnueLoaded });
      }
    }
  }

  async loadFromUrl(url: string, kind: 'wasm' | 'nnue'): Promise<void> {
    const trimmed = url.trim();
    if (!trimmed) throw new Error('请输入有效的资源 URL');
    const resp = await fetch(trimmed, buildAssetFetchInit(trimmed));
    if (!resp.ok) {
      throw new Error(`下载失败（HTTP ${resp.status}）`);
    }
    const buf = await resp.arrayBuffer();
    const urlPath = trimmed.split('?')[0] || '';
    const inferredName = urlPath.split('/').pop() || (kind === 'wasm' ? 'xiangqix_engine.wasm' : 'weights.xqnn');
    if (kind === 'wasm') {
      await this.loadWasmBytes(buf, inferredName);
    } else {
      await this.loadNnueBytes(buf, inferredName);
    }
  }

  async clearCache(): Promise<void> {
    this.terminateWorker('已清除本地缓存的 WASM 引擎');
    this.cachedWasmBytes = null;
    this.cachedNnueBytes = null;
    this.hydratePromise = null;
    await idbClearAll();
    this.emit({
      phase: 'idle',
      abiVersion: null,
      nnueLoaded: false,
      wasmName: null,
      wasmSize: 0,
      nnueName: null,
      nnueSize: 0,
      error: null,
      hydratedFromCache: false,
    });
  }

  private terminateWorker(reason: string) {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    const err = new Error(reason);
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
  }

  /**
   * Immediately cancels any in-flight search by restarting the worker from cached bytes.
   */
  async abortActiveSearch(): Promise<void> {
    this.terminateWorker('已取消当前引擎质检');
    if (this.cachedWasmBytes) {
      await this.initializeWorkerFromMemory();
    }
  }

  /**
   * Serializes search requests so concurrent single-puzzle edits and batch jobs
   * never interleave inside the single WASM instance.
   */
  async searchFen(fen: string, budget: AuditSearchBudget = SINGLE_AUDIT_BUDGET): Promise<WasmSearchEnvelope> {
    const task = this.searchQueue.then(async () => {
      if (this.status.phase !== 'ready') {
        throw new Error('WASM 引擎尚未就绪');
      }
      const resp = await this.sendRequest({
        id: this.reqSeq++,
        type: 'search',
        fen,
        depth: budget.depth,
        movetimeMs: budget.movetimeMs,
        nodes: budget.nodes,
        multipv: budget.multipv,
        skill: budget.skill,
      });
      if (resp.ok && resp.type === 'search') {
        return resp.result;
      }
      throw new Error('引擎搜索未返回有效结果');
    });
    // Keep queue alive even if a single search rejects.
    this.searchQueue = task.catch(() => undefined);
    return task;
  }

  async auditPuzzle(
    puzzle: AuditPuzzleTarget,
    budget: AuditSearchBudget = SINGLE_AUDIT_BUDGET,
  ): Promise<PuzzleAuditReport> {
    try {
      const res = await this.searchFen(puzzle.fen, budget);
      return evaluateSearchOutcome(puzzle, res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        itemKey: puzzle.itemKey,
        title: puzzle.title,
        severity: 'warn',
        issues: [
          {
            code: 'search_error',
            severity: 'warn',
            title: '引擎搜索未完成',
            detail: msg,
          },
        ],
        expectedFirstMove: normalizeIccs(puzzle.solutionIccs[0]),
        engineBestMove: null,
        scoreCp: null,
        mateIn: null,
        secondMove: null,
        secondScoreCp: null,
        secondMateIn: null,
        depth: 0,
        elapsedMs: 0,
        nnue: this.status.nnueLoaded,
      };
    }
  }
}

export const wasmAuditClient = new WasmAuditClient();
