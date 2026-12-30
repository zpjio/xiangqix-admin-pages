import type { LocaleCode, PackCategory, TriggerTranslateResultItem } from '../types/admin';

export type PackGameCategory = PackCategory;

export const PACK_GAME_CATEGORY_LABELS: Record<PackGameCategory, string> = {
  modern: '现代名局',
  ancient: '古谱名局',
  opening: '开局定式',
  endgame: '经典残局',
};

const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * Auto-generates a backend-compatible content pack slug (`[a-z0-9_-]{2,64}`)
 * so ops users do not need to invent slugs manually when creating a pack.
 */
export function generatePackSlug(
  category: PackGameCategory,
  now: Date = new Date(),
  rand: () => number = Math.random,
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(rand() * SLUG_ALPHABET.length) % SLUG_ALPHABET.length;
    suffix += SLUG_ALPHABET[idx];
  }
  return `${category}-${datePart}-${suffix}`;
}

export function failedSlotKey(entityId: string, locale: LocaleCode | string): string {
  return `${entityId}::${locale}`;
}

/**
 * Groups failed `(entityId, locale)` translation results by locale so retry calls only
 * re-run the exact failed slots instead of re-translating already succeeded locales.
 */
export function groupFailedSlotsByLocale(
  items: TriggerTranslateResultItem[],
  chunkSize = 5,
): Array<{ locale: LocaleCode; entityIds: string[] }> {
  const byLocale = new Map<LocaleCode, string[]>();
  const seen = new Set<string>();
  for (const item of items) {
    const key = failedSlotKey(item.entityId, item.locale);
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byLocale.get(item.locale) ?? [];
    list.push(item.entityId);
    byLocale.set(item.locale, list);
  }
  const chunks: Array<{ locale: LocaleCode; entityIds: string[] }> = [];
  const step = Math.max(1, chunkSize);
  for (const [locale, ids] of byLocale.entries()) {
    for (let i = 0; i < ids.length; i += step) {
      chunks.push({ locale, entityIds: ids.slice(i, i + step) });
    }
  }
  return chunks;
}
