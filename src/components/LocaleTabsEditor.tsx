import { useState } from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { formatDateTime } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import {
  ALL_LOCALES,
  TARGET_LOCALES,
  type I18nEntityType,
  type LocaleCode,
  type ToastItem,
  type TranslationStatus,
} from '../types/admin';

export interface LocaleFieldSpec {
  key: string;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  requiredInSource?: boolean;
}

export interface LocaleRecordValue {
  [fieldKey: string]: string;
}

export interface LocaleMetaStatus {
  status?: TranslationStatus | string | null;
  isStale?: boolean | null;
  updatedAt?: number | null;
}

interface LocaleTabsEditorProps {
  fields: LocaleFieldSpec[];
  values: Record<LocaleCode, LocaleRecordValue>;
  statuses?: Partial<Record<LocaleCode, LocaleMetaStatus>>;
  onChange: (next: Record<LocaleCode, LocaleRecordValue>) => void;
  /** Optional: when editing an existing DB entity, enables "AI 一键翻译" & "标记已审定". */
  api?: AdminApiClient;
  entityType?: I18nEntityType;
  entityId?: string;
  onNotify?: (message: string, tone?: ToastItem['tone']) => void;
  onAfterRemoteAction?: () => Promise<void> | void;
  compact?: boolean;
}

export const LOCALE_LABELS: Record<LocaleCode, { short: string; full: string }> = {
  'zh-CN': { short: '简中 (源)', full: '简体中文 · 源语种' },
  'zh-TW': { short: '繁中', full: '繁體中文 (zh-TW)' },
  en: { short: 'EN', full: 'English (en)' },
  vi: { short: 'VI', full: 'Tiếng Việt (vi)' },
};

export function getTranslationBadge(
  locale: LocaleCode,
  hasContent: boolean,
  meta?: LocaleMetaStatus,
): { label: string; className: string } {
  if (!hasContent) {
    return {
      label: '缺失',
      className: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
    };
  }
  if (locale === 'zh-CN') {
    return {
      label: '源语种',
      className: 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] border-[var(--xq-accent)]/30',
    };
  }
  if (meta?.isStale) {
    return {
      label: '已过期',
      className: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    };
  }
  switch (meta?.status) {
    case 'verified':
      return {
        label: '已审定',
        className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    case 'reviewed':
      return {
        label: '已复核',
        className: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
      };
    case 'machine':
      return {
        label: 'AI已译',
        className: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
      };
    default:
      return {
        label: '草稿',
        className: 'bg-white/10 text-[var(--xq-text-muted)] border-[var(--xq-border)]',
      };
  }
}

export function createEmptyLocaleValues(fields: LocaleFieldSpec[]): Record<LocaleCode, LocaleRecordValue> {
  const makeBlank = (): LocaleRecordValue => {
    const obj: LocaleRecordValue = {};
    for (const f of fields) obj[f.key] = '';
    return obj;
  };
  return {
    'zh-CN': makeBlank(),
    'zh-TW': makeBlank(),
    en: makeBlank(),
    vi: makeBlank(),
  };
}

export function LocaleTabsEditor({
  fields,
  values,
  statuses,
  onChange,
  api,
  entityType,
  entityId,
  onNotify,
  onAfterRemoteAction,
  compact = false,
}: LocaleTabsEditorProps) {
  const [activeLocale, setActiveLocale] = useState<LocaleCode>('zh-CN');
  const [translating, setTranslating] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const primaryFieldKey = fields[0]?.key || 'title';
  const currentRecord = values[activeLocale] || {};
  const sourceRecord = values['zh-CN'] || {};

  const updateField = (key: string, val: string) => {
    onChange({
      ...values,
      [activeLocale]: {
        ...currentRecord,
        [key]: val,
      },
    });
  };

  const handleAiTranslate = async (locales: LocaleCode[]) => {
    if (!api || !entityType || !entityId || translating) return;
    setTranslating(true);
    try {
      const res = await api.triggerI18nTranslate({
        entityType,
        entityId,
        targetLocales: locales,
        force: true,
      });
      if (res.failed > 0) {
        const firstErr = res.results.find((r) => r.error)?.error || '部分语种翻译失败';
        onNotify?.(`AI 翻译完成：成功 ${res.succeeded}，失败 ${res.failed}（${firstErr}）`, 'warning');
      } else {
        onNotify?.(`AI 翻译成功：已生成 ${res.succeeded} 个语种`, 'success');
      }
      await onAfterRemoteAction?.();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'AI 翻译请求失败', 'error');
    } finally {
      setTranslating(false);
    }
  };

  const handleMarkVerified = async () => {
    if (!api || !entityType || !entityId || activeLocale === 'zh-CN' || verifying) return;
    setVerifying(true);
    try {
      await api.updateI18nStatus(entityType, entityId, activeLocale, 'verified');
      onNotify?.(`已将 ${LOCALE_LABELS[activeLocale].short} 标记为「已审定」`, 'success');
      await onAfterRemoteAction?.();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : '更新审定状态失败', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const canRemoteAction = Boolean(api && entityType && entityId);

  return (
    <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/70 overflow-hidden">
      {/* Locale Tab Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="四语种切换">
          {ALL_LOCALES.map((loc) => {
            const hasContent = Boolean((values[loc]?.[primaryFieldKey] || '').trim());
            const badge = getTranslationBadge(loc, hasContent, statuses?.[loc]);
            const active = activeLocale === loc;
            return (
              <button
                key={loc}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveLocale(loc)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] border border-[var(--xq-accent)]/40'
                    : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] border border-transparent'
                }`}
              >
                <span>{LOCALE_LABELS[loc].short}</span>
                <span
                  className={`rounded-full border px-1.5 py-0.2 text-[10px] leading-tight ${badge.className}`}
                >
                  {badge.label}
                </span>
              </button>
            );
          })}
        </div>

        {canRemoteAction && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeLocale !== 'zh-CN' && (
              <button
                type="button"
                disabled={verifying}
                onClick={() => void handleMarkVerified()}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3 w-3" />
                <span>{verifying ? '提交中…' : '标记已审定'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={translating}
              onClick={() =>
                void handleAiTranslate(
                  activeLocale === 'zh-CN' ? TARGET_LOCALES : [activeLocale],
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-violet-500/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-300 hover:bg-violet-500/25 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-3 w-3" />
              <span>
                {translating
                  ? 'AI 翻译中…'
                  : activeLocale === 'zh-CN'
                    ? 'AI 一键翻译全部语种'
                    : `AI 翻译 ${LOCALE_LABELS[activeLocale].short}`}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Editor Body: Side-by-side zh-CN source reference when editing non-zh-CN */}
      <div className={compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'}>
        {activeLocale !== 'zh-CN' && (
          <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)]/80 px-3 py-2 text-[11px] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-[var(--xq-text-muted)]">
              <span>简体中文源文参考 (zh-CN)</span>
              {statuses?.[activeLocale]?.updatedAt ? (
                <span className="font-mono-num text-[10px]">
                  当前译文更新于 {formatDateTime(statuses[activeLocale]!.updatedAt!)}
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
              {fields.map((f) => (
                <div key={f.key} className="truncate text-[var(--xq-text-secondary)]">
                  <span className="text-[var(--xq-text-muted)]">{f.label}：</span>
                  <span>{sourceRecord[f.key] || '—'}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5">
          {fields.map((field) => {
            const val = currentRecord[field.key] ?? '';
            const required = activeLocale === 'zh-CN' && Boolean(field.requiredInSource);
            return (
              <label key={`${activeLocale}-${field.key}`} className="block space-y-1 text-xs">
                <span className="flex items-center justify-between text-[var(--xq-text-muted)]">
                  <span>
                    {field.label}
                    <span className="ml-1 font-mono text-[10px] opacity-70">[{activeLocale}]</span>
                  </span>
                  {required && <span className="text-[10px] text-[var(--xq-amber)]">源语种必填</span>}
                </span>
                {field.multiline ? (
                  <textarea
                    rows={field.rows ?? 3}
                    required={required}
                    value={val}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    placeholder={field.placeholder || `${field.label} (${activeLocale})`}
                    className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 py-2 text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                ) : (
                  <input
                    type="text"
                    required={required}
                    value={val}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    placeholder={field.placeholder || `${field.label} (${activeLocale})`}
                    className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 py-2 text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                )}
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
