import assert from 'node:assert/strict';
import test from 'node:test';
import {
  failedSlotKey,
  generatePackSlug,
  groupFailedSlotsByLocale,
  PACK_GAME_CATEGORY_LABELS,
} from './i18nHelpers';
import { getTranslationBadge } from '../components/LocaleTabsEditor';

test('PACK_GAME_CATEGORY_LABELS matches unified 4-category schema', () => {
  assert.deepEqual(Object.keys(PACK_GAME_CATEGORY_LABELS), [
    'modern',
    'ancient',
    'opening',
    'endgame',
  ]);
  assert.equal(PACK_GAME_CATEGORY_LABELS.modern, '现代名局');
  assert.equal(PACK_GAME_CATEGORY_LABELS.ancient, '古谱名局');
  assert.equal(PACK_GAME_CATEGORY_LABELS.opening, '开局定式');
  assert.equal(PACK_GAME_CATEGORY_LABELS.endgame, '经典残局');
});

test('groupFailedSlotsByLocale deduplicates and chunks exact failed slots', () => {
  const grouped = groupFailedSlotsByLocale(
    [
      { entityId: 'a', locale: 'en', status: 'failed', error: 'err1' },
      { entityId: 'a', locale: 'en', status: 'failed', error: 'dup' },
      { entityId: 'b', locale: 'en', status: 'failed', error: 'err2' },
      { entityId: 'c', locale: 'en', status: 'failed', error: 'err3' },
      { entityId: 'a', locale: 'vi', status: 'failed', error: 'err4' },
    ],
    2,
  );

  assert.equal(failedSlotKey('a', 'en'), 'a::en');
  assert.deepEqual(grouped, [
    { locale: 'en', entityIds: ['a', 'b'] },
    { locale: 'en', entityIds: ['c'] },
    { locale: 'vi', entityIds: ['a'] },
  ]);
});

test('getTranslationBadge uses AI已译 for machine status instead of 初翻', () => {
  const badge = getTranslationBadge('en', true, { status: 'machine', isStale: false });
  assert.equal(badge.label, 'AI已译');
  assert.equal(getTranslationBadge('en', true, { status: 'reviewed' }).label, '已复核');
  assert.equal(getTranslationBadge('en', true, { status: 'verified' }).label, '已审定');
  assert.equal(getTranslationBadge('en', true, { status: 'verified', isStale: true }).label, '已过期');
});

test('generatePackSlug produces server-valid slug with category and date', () => {
  const slug = generatePackSlug('ancient', new Date('2026-12-30T04:00:00Z'), () => 0.1);
  assert.match(slug, /^[a-z][a-z0-9_-]{1,63}$/);
  assert.ok(slug.startsWith('ancient-20261230-'));
});
