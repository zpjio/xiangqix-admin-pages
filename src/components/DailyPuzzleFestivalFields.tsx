import { X } from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type {
  DailyPuzzleOverride,
  DailyPuzzleTheme,
  DailyPuzzleThemeScope,
  LocaleCode,
  ToastItem,
} from '../types/admin';
import {
  LocaleTabsEditor,
  type LocaleFieldSpec,
  type LocaleMetaStatus,
  type LocaleRecordValue,
} from './LocaleTabsEditor';

export const DAILY_THEME_OPTIONS: { value: '' | DailyPuzzleTheme; label: string }[] = [
  { value: '', label: '默认（常规每日一题）' },
  { value: 'festival_red', label: '节日朱红（春节 / 元宵 / 国庆等）' },
  { value: 'festival_moon', label: '中秋月色（中秋 / 团圆主题）' },
  { value: 'solar_term', label: '节气竹青（清明 / 端午 / 节气主题）' },
  { value: 'classic_egg', label: '古谱彩蛋（百局象棋谱 / 橘中秘特辑）' },
];

export const DAILY_THEME_LABEL: Record<string, string> = {
  festival_red: '节日朱红',
  festival_moon: '中秋月色',
  solar_term: '节气竹青',
  classic_egg: '古谱彩蛋',
};

export const DAILY_THEME_SCOPE_OPTIONS: { value: DailyPuzzleThemeScope; label: string }[] = [
  { value: 'translated_only', label: '仅已翻译语种展示主题（防串语，推荐）' },
  { value: 'zh_only', label: '仅中文语种展示（zh-CN / zh-TW）' },
  { value: 'all', label: '全语种展示（主题视觉通用）' },
];

export interface DailyPuzzleFestivalFieldsProps {
  theme: string;
  themeScope: DailyPuzzleThemeScope;
  badge: string;
  stampText: string;
  eggNote: string;
  onThemeChange: (v: string) => void;
  onThemeScopeChange: (v: DailyPuzzleThemeScope) => void;
  onBadgeChange: (v: string) => void;
  onStampTextChange: (v: string) => void;
  onEggNoteChange: (v: string) => void;
}

export function DailyPuzzleFestivalFields({
  theme,
  themeScope,
  badge,
  stampText,
  eggNote,
  onThemeChange,
  onThemeScopeChange,
  onBadgeChange,
  onStampTextChange,
  onEggNoteChange,
}: DailyPuzzleFestivalFieldsProps) {
  return (
    <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/55 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12px] font-semibold text-[var(--xq-text-primary)]">
          节日皮肤与彩蛋配置（选填，留空则按常规样式展示）
        </div>
        <span className="text-[11px] text-[var(--xq-text-muted)]">
          多语言防串语策略：默认仅对已翻译语种展示节日主题
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label
            htmlFor="override-theme"
            className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
          >
            卡片主题皮肤
          </label>
          <select
            id="override-theme"
            value={theme}
            onChange={(e) => onThemeChange(e.target.value)}
            className="min-h-[40px] md:min-h-[36px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12.5px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
          >
            {DAILY_THEME_OPTIONS.map((opt) => (
              <option key={opt.value || 'none'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="override-theme-scope"
            className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
          >
            多语言生效范围
          </label>
          <select
            id="override-theme-scope"
            value={themeScope}
            onChange={(e) => onThemeScopeChange(e.target.value as DailyPuzzleThemeScope)}
            className="min-h-[40px] md:min-h-[36px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12.5px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
          >
            {DAILY_THEME_SCOPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="override-badge"
            className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
          >
            节日 / 彩蛋徽章（简中）
          </label>
          <input
            id="override-badge"
            type="text"
            value={badge}
            onChange={(e) => onBadgeChange(e.target.value)}
            placeholder="如：中秋特辑"
            className="min-h-[40px] md:min-h-[36px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12.5px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="override-stamp"
            className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
          >
            印章短字（1~2字）
          </label>
          <input
            id="override-stamp"
            type="text"
            maxLength={8}
            value={stampText}
            onChange={(e) => onStampTextChange(e.target.value)}
            placeholder="如：春 / 赏"
            className="min-h-[40px] md:min-h-[36px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12.5px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="override-egg-note"
          className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
        >
          过关彩蛋寄语（简中，过关后在结果卡片展示）
        </label>
        <input
          id="override-egg-note"
          type="text"
          value={eggNote}
          onChange={(e) => onEggNoteChange(e.target.value)}
          placeholder="如：花好月圆，妙手连珠！祝棋艺精进。"
          className="min-h-[40px] md:min-h-[36px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12.5px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
        />
      </div>
    </div>
  );
}

export interface DailyPuzzleOverrideI18nModalProps {
  item: DailyPuzzleOverride;
  fields: LocaleFieldSpec[];
  values: Record<LocaleCode, LocaleRecordValue>;
  statuses: Partial<Record<LocaleCode, LocaleMetaStatus>>;
  saving: boolean;
  api: AdminApiClient;
  onChange: (values: Record<LocaleCode, LocaleRecordValue>) => void;
  onClose: () => void;
  onSave: () => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onAfterRemoteAction: () => Promise<void>;
}

export function DailyPuzzleOverrideI18nModal({
  item,
  fields,
  values,
  statuses,
  saving,
  api,
  onChange,
  onClose,
  onSave,
  onNotify,
  onAfterRemoteAction,
}: DailyPuzzleOverrideI18nModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-3">
          <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
            节日插播题四语言文案 · {item.puzzleDate} · {item.title}
          </h3>
          <button
            type="button"
            onClick={() => !saving && onClose()}
            className="p-1 text-[var(--xq-text-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <LocaleTabsEditor
          fields={fields}
          values={values}
          statuses={statuses}
          onChange={onChange}
          api={api}
          entityType="daily_puzzle"
          entityId={item.id}
          onNotify={onNotify}
          onAfterRemoteAction={onAfterRemoteAction}
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg border border-[var(--xq-border)] px-3.5 py-2 text-xs text-[var(--xq-text-secondary)]"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-xs font-semibold text-[var(--xq-accent-fg)]"
          >
            {saving ? '保存中…' : '保存四语言'}
          </button>
        </div>
      </div>
    </div>
  );
}
