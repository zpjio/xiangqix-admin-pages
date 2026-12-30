#!/usr/bin/env node
/**
 * Syncs the pinned `xiangqix-engine` WASM artifact (shared with `xiangqix-mobile`)
 * into `public/engine/xiangqix_engine.wasm` for zero-upload admin deep auditing.
 *
 * Resolution order (handles private repo `zpjio/xiangqix-engine` cleanly):
 *   1. `--from-file <path>`: copy an explicit local `.wasm` file.
 *   2. Sibling repo copy: `../xiangqix-mobile/packages/app/engine-assets/xiangqix_engine.wasm`
 *      (zero network or token needed when repos are checked out side-by-side).
 *   3. GitHub Releases API using `GITHUB_TOKEN` / `GH_TOKEN` / `CROSS_REPO_TOKEN`.
 *   4. `gh release download` CLI fallback (uses local logged-in `gh auth` session).
 *
 * Usage:
 *   node scripts/sync-engine-wasm.mjs
 *   GITHUB_TOKEN=ghp_... node scripts/sync-engine-wasm.mjs
 *   node scripts/sync-engine-wasm.mjs --from-file /path/to/xiangqix_engine.wasm
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'zpjio/xiangqix-engine';
const ASSET_NAME = 'xiangqix_engine-weapp-mvp-i32.wasm';

const PINNED_RELEASES = {
  'v7.2.2': {
    bytes: 544277,
    sha256: '0675b2e0c7537453ea7a76f4eb2e4ae500cf8fbbfc3fad041feb0f74dd918a40',
  },
  'v7.2.0': {
    bytes: 541017,
    sha256: 'ffdc96aef041f49432149c7406e672bed153c39127b621f22cab73a59bc1fb83',
  },
};

const DEFAULT_TAG = 'v7.2.2';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const outDir = path.join(repoRoot, 'public', 'engine');
const outPath = path.join(outDir, 'xiangqix_engine.wasm');
const siblingMobileWasm = path.resolve(
  repoRoot,
  '../xiangqix-mobile/packages/app/engine-assets/xiangqix_engine.wasm',
);

const args = process.argv.slice(2);
const fromFileIdx = args.indexOf('--from-file');
const fromFile = fromFileIdx >= 0 ? args[fromFileIdx + 1] : null;
const tagIdx = args.indexOf('--tag');
const targetTag = (tagIdx >= 0 ? args[tagIdx + 1] : null) || DEFAULT_TAG;

const sha256Hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function verifyPinned(bytes, expectedTag) {
  const hash = sha256Hex(bytes);
  const spec = PINNED_RELEASES[expectedTag];
  if (spec) {
    if (bytes.byteLength !== spec.bytes || hash !== spec.sha256) {
      throw new Error(
        `SHA-256 / size mismatch for ${expectedTag}: got ${bytes.byteLength} bytes (${hash}), expected ${spec.bytes} bytes (${spec.sha256})`,
      );
    }
    console.log(`[sync-engine-wasm] verified ${expectedTag} SHA-256 (${hash.slice(0, 12)}...)`);
    return;
  }
  console.log(`[sync-engine-wasm] unpinned tag ${expectedTag}, SHA-256=${hash.slice(0, 12)}...`);
}

async function downloadViaGitHubApi(tag, token) {
  const releaseUrl = `https://api.github.com/repos/${REPO}/releases/tags/${tag}`;
  const relResp = await fetch(releaseUrl, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'xiangqix-admin-pages-sync',
    },
  });
  if (!relResp.ok) {
    throw new Error(`GitHub API ${releaseUrl} -> HTTP ${relResp.status}`);
  }
  const release = await relResp.json();
  const asset = (release.assets || []).find((a) => a.name === ASSET_NAME);
  if (!asset) {
    throw new Error(`asset ${ASSET_NAME} not found in ${REPO}@${tag}`);
  }
  const binResp = await fetch(asset.url, {
    redirect: 'follow',
    headers: {
      Accept: 'application/octet-stream',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'xiangqix-admin-pages-sync',
    },
  });
  if (!binResp.ok) {
    throw new Error(`GitHub Asset API ${asset.url} -> HTTP ${binResp.status}`);
  }
  return Buffer.from(await binResp.arrayBuffer());
}

function downloadViaGhCli(tag) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xq-wasm-'));
  try {
    execFileSync(
      'gh',
      ['release', 'download', tag, '-R', REPO, '-p', ASSET_NAME, '-D', tmpDir],
      { stdio: 'pipe' },
    );
    return fs.readFileSync(path.join(tmpDir, ASSET_NAME));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  let bytes;

  if (fromFile) {
    bytes = fs.readFileSync(fromFile);
    console.log(`[sync-engine-wasm] loaded local file: ${fromFile} (${bytes.byteLength} bytes)`);
  } else if (fs.existsSync(siblingMobileWasm)) {
    bytes = fs.readFileSync(siblingMobileWasm);
    const hash = sha256Hex(bytes);
    const matchedTag = Object.entries(PINNED_RELEASES).find(
      ([, spec]) => spec.bytes === bytes.byteLength && spec.sha256 === hash,
    )?.[0];
    console.log(
      `[sync-engine-wasm] reused sibling xiangqix-mobile asset (${matchedTag || 'custom'}, ${bytes.byteLength} bytes)`,
    );
  } else {
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || process.env.CROSS_REPO_TOKEN || '';
    if (token) {
      console.log(`[sync-engine-wasm] downloading ${REPO}@${targetTag} via GitHub API ...`);
      bytes = await downloadViaGitHubApi(targetTag, token);
      verifyPinned(bytes, targetTag);
    } else {
      console.log(`[sync-engine-wasm] no GITHUB_TOKEN set; trying local 'gh release download' for ${REPO}@${targetTag} ...`);
      try {
        bytes = downloadViaGhCli(targetTag);
        verifyPinned(bytes, targetTag);
      } catch (err) {
        throw new Error(
          `cannot download from private repo ${REPO} (${err instanceof Error ? err.message : String(err)}).\n` +
            `  请选择以下任一方式：\n` +
            `  1) 确保同级目录存在 ../xiangqix-mobile/packages/app/engine-assets/xiangqix_engine.wasm\n` +
            `  2) 设置 GITHUB_TOKEN / GH_TOKEN 后重跑\n` +
            `  3) 登录 GitHub CLI (gh auth login) 后重跑\n` +
            `  4) 使用 --from-file <本地 .wasm 路径>`,
        );
      }
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outPath, bytes);
  console.log(`[sync-engine-wasm] wrote ${path.relative(repoRoot, outPath)}`);
}

main().catch((err) => {
  console.error(`[sync-engine-wasm] failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
