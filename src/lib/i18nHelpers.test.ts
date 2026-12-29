import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultGameCategoryForPack,
  failedSlotKey,
  groupFailedSlotsByLocale,
} from './i18nHelpers';
import { getTranslationBadge } from '../components/LocaleTabsEditor';

test('defaultGameCategoryForPack maps pack categories sensibly', () => {
  assert.equal(defaultGameCategoryForPack('classic'), 'ancient');
  assert.equal(defaultGameCategoryForPack('opening'), 'opening');
  assert.equal(defaultGameCategoryForPack('endgame'), 'endgame');
  assert.equal(defaultGameCategoryForPack('master'), 'modern');
  assert.equal(defaultGameCategoryForPack('tournament'), 'modern');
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
