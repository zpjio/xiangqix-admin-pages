#!/usr/bin/env node
/**
 * Syncs the pinned `xiangqix-engine` WASM artifact (shared with `xiangqix-mobile`)
 * into `public/engine/xiangqix_engine.wasm` for zero-upload admin deep auditing.
 *
 * Usage:
 *   node scripts/sync-engine-wasm.mjs                  # fetch from GitHub Release v7.2.0 & verify SHA-256
 *   node scripts/sync-engine-wasm.mjs --from-file <p>  # copy local build (skips pinned SHA-256 check)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PINNED = {
  engineRef: 'v7.2.0',
  variant: 'weapp-mvp-i32',
  bytes: 541017,
  sha256: 'ffdc96aef041f49432149c7406e672bed153c39127b621f22cab73a59bc1fb83',
};

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const outDir = path.join(repoRoot, 'public', 'engine');
const outPath = path.join(outDir, 'xiangqix_engine.wasm');

const args = process.argv.slice(2);
const fromFileIdx = args.indexOf('--from-file');
const fromFile = fromFileIdx >= 0 ? args[fromFileIdx + 1] : null;

const sha256Hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function main() {
  let bytes;
  if (fromFile) {
    bytes = fs.readFileSync(fromFile);
    console.log(`[sync-engine-wasm] loaded local file: ${fromFile} (${bytes.byteLength} bytes)`);
  } else {
    const url = `https://github.com/zpjio/xiangqix-engine/releases/download/${PINNED.engineRef}/xiangqix_engine-${PINNED.variant}.wasm`;
    console.log(`[sync-engine-wasm] downloading ${url} ...`);
    const resp = await fetch(url, { redirect: 'follow' });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} fetching ${url}`);
    }
    bytes = Buffer.from(await resp.arrayBuffer());
    const hash = sha256Hex(bytes);
    if (bytes.byteLength !== PINNED.bytes || hash !== PINNED.sha256) {
      throw new Error(
        `SHA-256 / size mismatch: got ${bytes.byteLength} bytes (${hash}), expected ${PINNED.bytes} bytes (${PINNED.sha256})`,
      );
    }
    console.log(`[sync-engine-wasm] verified SHA-256 (${hash.slice(0, 12)}...)`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outPath, bytes);
  console.log(`[sync-engine-wasm] wrote ${path.relative(repoRoot, outPath)}`);
}

main().catch((err) => {
  console.error(`[sync-engine-wasm] failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
