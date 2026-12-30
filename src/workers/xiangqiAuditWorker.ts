/**
 * Browser Web Worker wrapper for `xiangqix-engine` WASM (ABI v4/v5).
 *
 * Auto-detects and supports BOTH engine WASM variants:
 * 1. `weapp-mvp-i32` (ABI v5, used by `xiangqix-mobile`):
 *    `xiangqix_wasm_search_into` + `xiangqix_wasm_last_error_into` (i32 buffer ABI)
 * 2. Standard 64-bit WASM (ABI v4+):
 *    `xiangqix_wasm_search_json` + `xiangqix_wasm_last_error_json` (packed u64/BigInt ABI)
 *
 * Runs synchronous MultiPV search off the main thread so single-puzzle editing
 * and batch JSON puzzle auditing never freeze the admin UI.
 */

interface WasmEngineExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  xiangqix_wasm_abi_version: () => number;
  xiangqix_wasm_alloc: (len: number) => number;
  xiangqix_wasm_dealloc: (ptr: number, len: number) => void;
  xiangqix_wasm_set_hash_mb: (mb: number) => number;
  xiangqix_wasm_load_nnue_bytes: (ptr: number, len: number) => number;
  xiangqix_wasm_nnue_state: () => number;
  xiangqix_wasm_new_game: () => void;
  xiangqix_wasm_request_stop: () => void;
  // Standard 64-bit ABI v4+
  xiangqix_wasm_search_json?: (
    fenPtr: number,
    fenLen: number,
    depth: number,
    movetimeMs: bigint,
    nodes: bigint,
    multipv: number,
    skill: number,
  ) => bigint;
  xiangqix_wasm_last_error_json?: () => bigint;
  // weapp-mvp-i32 ABI v5 (shared with xiangqix-mobile)
  xiangqix_wasm_search_into?: (
    fenPtr: number,
    fenLen: number,
    depth: number,
    movetimeMs: number,
    nodes: number,
    multipv: number,
    skill: number,
    outPtr: number,
    outCap: number,
  ) => number;
  xiangqix_wasm_last_error_into?: (outPtr: number, outCap: number) => number;
}

export interface WasmSearchLine {
  multipv: number;
  depth: number;
  seldepth: number;
  scoreCp: number;
  mateIn: number | null;
  nodes: number;
  pv: string[];
}

export interface WasmSearchEnvelope {
  ok: boolean;
  error?: string;
  message?: string;
  bestmove?: string | null;
  ponder?: string | null;
  depth?: number;
  seldepth?: number;
  scoreCp?: number;
  mateIn?: number | null;
  nodes?: number;
  elapsedMs?: number;
  nnue?: boolean;
  lines?: WasmSearchLine[];
}

export type AuditWorkerRequest =
  | {
      id: number;
      type: 'init';
      wasmBytes: ArrayBuffer;
      nnueBytes?: ArrayBuffer | null;
      hashMb?: number;
    }
  | {
      id: number;
      type: 'load_nnue';
      nnueBytes: ArrayBuffer;
    }
  | {
      id: number;
      type: 'search';
      fen: string;
      depth: number;
      movetimeMs: number;
      nodes: number;
      multipv: number;
      skill: number;
    };

export type AuditWorkerResponse =
  | {
      id: number;
      type: 'init';
      ok: true;
      abiVersion: number;
      nnueLoaded: boolean;
    }
  | {
      id: number;
      type: 'load_nnue';
      ok: true;
      nnueLoaded: boolean;
    }
  | {
      id: number;
      type: 'search';
      ok: true;
      result: WasmSearchEnvelope;
    }
  | {
      id: number;
      type: AuditWorkerRequest['type'];
      ok: false;
      error: string;
    };

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');
const DEFAULT_INTO_BUF_CAP = 64 * 1024;

let exportsRef: WasmEngineExports | null = null;
let searchMode: 'into' | 'packed' | null = null;

function readPackedJson(exports: WasmEngineExports, packed: bigint): string {
  const ptr = Number((packed >> 32n) & 0xffffffffn);
  const len = Number(packed & 0xffffffffn);
  if (ptr === 0 || len === 0) return '';
  try {
    const view = new Uint8Array(exports.memory.buffer, ptr, len);
    const copy = view.slice();
    return textDecoder.decode(copy);
  } finally {
    exports.xiangqix_wasm_dealloc(ptr, len);
  }
}

function callIntoBuffer(
  exports: WasmEngineExports,
  fn: (outPtr: number, outCap: number) => number,
  initialCap = DEFAULT_INTO_BUF_CAP,
): string {
  let cap = initialCap;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ptr = exports.xiangqix_wasm_alloc(cap);
    if (!ptr) throw new Error('WASM 输出缓冲区分配失败');
    try {
      const written = fn(ptr, cap);
      if (written >= 0) {
        if (written === 0) return '';
        const copy = new Uint8Array(exports.memory.buffer, ptr, written).slice();
        return textDecoder.decode(copy);
      }
      // Negative return value indicates required byte capacity (`-needed`).
      const needed = -written;
      if (attempt === 0 && needed > cap && needed <= 4 * 1024 * 1024) {
        cap = needed + 64;
        continue;
      }
      return '';
    } finally {
      exports.xiangqix_wasm_dealloc(ptr, cap);
    }
  }
  return '';
}

function readLastError(exports: WasmEngineExports): string {
  try {
    let raw = '';
    if (typeof exports.xiangqix_wasm_last_error_into === 'function') {
      raw = callIntoBuffer(exports, (p, c) => exports.xiangqix_wasm_last_error_into!(p, c), 4096);
    } else if (typeof exports.xiangqix_wasm_last_error_json === 'function') {
      raw = readPackedJson(exports, exports.xiangqix_wasm_last_error_json());
    }
    if (!raw) return 'WASM 引擎返回未知错误';
    const parsed = JSON.parse(raw) as { error?: string; message?: string };
    return parsed.error || parsed.message || raw;
  } catch {
    return 'WASM 引擎返回未知错误';
  }
}

function writeBytesToWasm(exports: WasmEngineExports, bytes: Uint8Array): { ptr: number; len: number } {
  const len = bytes.byteLength;
  const ptr = exports.xiangqix_wasm_alloc(len);
  if (!ptr && len > 0) {
    throw new Error('WASM 内存分配失败');
  }
  new Uint8Array(exports.memory.buffer, ptr, len).set(bytes);
  return { ptr, len };
}

function loadNnueIntoInstance(exports: WasmEngineExports, nnueBuffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(nnueBuffer);
  if (bytes.byteLength === 0) return false;
  const { ptr, len } = writeBytesToWasm(exports, bytes);
  try {
    const rc = exports.xiangqix_wasm_load_nnue_bytes(ptr, len);
    if (rc < 0) {
      throw new Error(`加载 NNUE 权重失败 (code=${rc})：${readLastError(exports)}`);
    }
    return exports.xiangqix_wasm_nnue_state() === 1;
  } finally {
    exports.xiangqix_wasm_dealloc(ptr, len);
  }
}

async function handleInit(req: Extract<AuditWorkerRequest, { type: 'init' }>): Promise<AuditWorkerResponse> {
  const imports: WebAssembly.Imports = {
    env: {
      xiangqix_now_ms: () => performance.now(),
    },
  };
  const { instance } = await WebAssembly.instantiate(req.wasmBytes, imports);
  const exports = instance.exports as unknown as WasmEngineExports;

  if (typeof exports.xiangqix_wasm_abi_version !== 'function') {
    throw new Error('所选 WASM 文件缺少 xiangqix_wasm_abi_version 导出，请确认是 xiangqix-engine 构建产物');
  }
  const abiVersion = exports.xiangqix_wasm_abi_version();
  if (abiVersion < 4) {
    throw new Error(`WASM ABI 版本过低（当前 v${abiVersion}，需要 >= v4）`);
  }

  let detectedMode: 'into' | 'packed' | null = null;
  if (typeof exports.xiangqix_wasm_search_into === 'function') {
    detectedMode = 'into';
  } else if (typeof exports.xiangqix_wasm_search_json === 'function') {
    detectedMode = 'packed';
  } else {
    throw new Error('所选 WASM 文件既无 xiangqix_wasm_search_into 也无 xiangqix_wasm_search_json 导出');
  }

  exports.xiangqix_wasm_set_hash_mb(Math.max(4, Math.min(64, req.hashMb ?? 16)));

  let nnueLoaded = exports.xiangqix_wasm_nnue_state() === 1;
  if (req.nnueBytes && req.nnueBytes.byteLength > 0) {
    nnueLoaded = loadNnueIntoInstance(exports, req.nnueBytes);
  }

  exportsRef = exports;
  searchMode = detectedMode;
  return {
    id: req.id,
    type: 'init',
    ok: true,
    abiVersion,
    nnueLoaded,
  };
}

function handleLoadNnue(req: Extract<AuditWorkerRequest, { type: 'load_nnue' }>): AuditWorkerResponse {
  if (!exportsRef) {
    throw new Error('请先加载 .wasm 引擎文件');
  }
  const nnueLoaded = loadNnueIntoInstance(exportsRef, req.nnueBytes);
  return {
    id: req.id,
    type: 'load_nnue',
    ok: true,
    nnueLoaded,
  };
}

function handleSearch(req: Extract<AuditWorkerRequest, { type: 'search' }>): AuditWorkerResponse {
  if (!exportsRef || !searchMode) {
    throw new Error('WASM 引擎尚未初始化');
  }
  const exports = exportsRef;
  exports.xiangqix_wasm_new_game();

  const fenBytes = textEncoder.encode(req.fen);
  const { ptr, len } = writeBytesToWasm(exports, fenBytes);
  const depth = Math.max(1, Math.floor(req.depth));
  const movetimeMs = Math.max(0, Math.floor(req.movetimeMs));
  const nodes = Math.max(0, Math.floor(req.nodes));
  const multipv = Math.max(1, Math.min(4, Math.floor(req.multipv)));
  const skill = Math.max(1, Math.min(20, Math.floor(req.skill)));

  let rawJson = '';
  try {
    if (searchMode === 'into') {
      rawJson = callIntoBuffer(exports, (outPtr, outCap) =>
        exports.xiangqix_wasm_search_into!(
          ptr,
          len,
          depth,
          movetimeMs >>> 0,
          nodes >>> 0,
          multipv,
          skill,
          outPtr,
          outCap,
        ),
      );
    } else {
      const packed = exports.xiangqix_wasm_search_json!(
        ptr,
        len,
        depth,
        BigInt(movetimeMs),
        BigInt(nodes),
        multipv,
        skill,
      );
      rawJson = readPackedJson(exports, packed);
    }
  } finally {
    exports.xiangqix_wasm_dealloc(ptr, len);
  }

  if (!rawJson) {
    throw new Error(readLastError(exports));
  }
  const parsed = JSON.parse(rawJson) as WasmSearchEnvelope;
  if (!parsed.ok) {
    throw new Error(parsed.error || parsed.message || readLastError(exports));
  }
  return {
    id: req.id,
    type: 'search',
    ok: true,
    result: parsed,
  };
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<AuditWorkerRequest>) => void) | null;
  postMessage: (msg: AuditWorkerResponse) => void;
};

workerScope.onmessage = async (ev: MessageEvent<AuditWorkerRequest>) => {
  const req = ev.data;
  try {
    let resp: AuditWorkerResponse;
    if (req.type === 'init') {
      resp = await handleInit(req);
    } else if (req.type === 'load_nnue') {
      resp = handleLoadNnue(req);
    } else {
      resp = handleSearch(req);
    }
    workerScope.postMessage(resp);
  } catch (err) {
    workerScope.postMessage({
      id: req.id,
      type: req.type,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
