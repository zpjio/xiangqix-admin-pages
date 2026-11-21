export function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return '—';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '—';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${day} ${h}:${min}:${sec}`;
}

export function formatDateShort(ms: number | null | undefined): string {
  if (!ms) return '—';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '—';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function truncateId(id: string, head = 8, tail = 4): string {
  if (!id || id.length <= head + tail + 1) return id;
  return `${id.slice(0, head)}…${id.slice(-tail)}`;
}

export function getDaysRemaining(expiresAt: number | null | undefined, now = Date.now()): number | null {
  if (!expiresAt) return null;
  const diff = expiresAt - now;
  return Math.ceil(diff / 86_400_000);
}

export function formatProviderName(provider: string): string {
  switch (provider) {
    case 'weapp':
      return '微信';
    case 'email':
      return '邮箱';
    case 'apple':
      return 'Apple';
    default:
      return provider;
  }
}

export function formatEntityTypeLabel(entityType: string): string {
  switch (entityType) {
    case 'game':
      return '棋谱';
    case 'folder':
      return '专题夹';
    case 'bookmark':
      return '收藏';
    case 'mistake_card':
      return '错题卡';
    case 'pref':
      return '偏好';
    case 'kv':
      return '进度统计';
    default:
      return entityType;
  }
}

export function formatPlatformLabel(platform: string): string {
  switch (platform) {
    case 'desktop':
      return '桌面端';
    case 'weapp':
      return '小程序';
    case 'h5':
      return 'H5 移动端';
    default:
      return platform;
  }
}

/**
 * Computes SHA-256 hex digest using Web Crypto with deterministic fallback.
 */
export async function sha256Hex(input: string): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash for non-subtle contexts
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  return part.repeat(4);
}
