import type { LocaleCode, PackCategory, TriggerTranslateResultItem } from '../types/admin';

export type PackGameCategory = 'modern' | 'ancient' | 'opening' | 'endgame';

export const PACK_GAME_CATEGORY_LABELS: Record<PackGameCategory, string> = {
  modern: '现代名局',
  ancient: '古谱经典',
  opening: '开局定式',
  endgame: '残局排局',
};

/** Maps a content pack's category to the default category for imported PGN games. */
export function defaultGameCategoryForPack(packCategory: PackCategory): PackGameCategory {
  switch (packCategory) {
    case 'classic':
      return 'ancient';
    case 'opening':
      return 'opening';
    case 'endgame':
      return 'endgame';
    case 'master':
    case 'tournament':
    default:
      return 'modern';
  }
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
