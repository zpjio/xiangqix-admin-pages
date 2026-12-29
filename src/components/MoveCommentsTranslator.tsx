import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Languages, Save, Sparkles, X } from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import {
  ALL_LOCALES,
  TARGET_LOCALES,
  type ContentPackGame,
  type GameTranslationDto,
  type LocaleCode,
  type ToastItem,
} from '../types/admin';
import { getTranslationBadge, LOCALE_LABELS } from './LocaleTabsEditor';

interface MoveCommentsTranslatorProps {
  api: AdminApiClient;
  packId: string;
  packTitle: string;
  game: ContentPackGame;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
}

interface FlatTreeNode {
  id: string;
  uci: string;
  depth: number;
  isVariation: boolean;
}

function flattenMoveTree(game: ContentPackGame): FlatTreeNode[] {
  const rootId = game.tree?.rootId || 'root';
  const nodesMap = game.tree?.nodes || {};
  const out: FlatTreeNode[] = [{ id: rootId, uci: '(开局/全局注释)', depth: 0, isVariation: false }];
  const visited = new Set<string>([rootId]);

  const walk = (parentId: string, depth: number) => {
    const parent = nodesMap[parentId];
    if (!parent?.children) return;
    parent.children.forEach((childId, idx) => {
      if (visited.has(childId)) return;
      visited.add(childId);
      const node = nodesMap[childId];
      if (!node) return;
      out.push({
        id: node.id || childId,
        uci: node.uci || '(节点)',
        depth,
        isVariation: idx > 0 || childId.includes('.v'),
      });
      walk(childId, depth + 1);
    });
  };
  walk(rootId, 1);
  return out;
}

function buildInitialLocaleDto(game: ContentPackGame, locale: LocaleCode): GameTranslationDto {
  const existing = game.translations?.[locale];
  if (existing) {
    return {
      title: existing.title || '',
      redPlayer: existing.redPlayer || '',
      blackPlayer: existing.blackPlayer || '',
      event: existing.event || '',
      openingTag: existing.openingTag || '',
      tags: [...(existing.tags || [])],
      notes: existing.notes || '',
      comments: { ...(existing.comments || {}) },
      status: existing.status,
      isStale: existing.isStale,
      updatedAt: existing.updatedAt,
    };
  }
  if (locale === 'zh-CN') {
    return {
      title: game.title || '',
      redPlayer: game.redPlayer || '',
      blackPlayer: game.blackPlayer || '',
      event: game.event || '',
      openingTag: game.opening || '',
      tags: [...(game.tags || [])],
      notes: game.notes || '',
      comments: {},
      status: 'verified',
      isStale: false,
    };
  }
  return {
    title: '',
    redPlayer: '',
    blackPlayer: '',
    event: '',
    openingTag: '',
    tags: [],
    notes: '',
    comments: {},
    status: 'draft',
    isStale: false,
  };
}

export function MoveCommentsTranslator({
  api,
  packId,
  packTitle,
  game,
  onClose,
  onSaved,
  onNotify,
}: MoveCommentsTranslatorProps) {
  const [activeLocale, setActiveLocale] = useState<LocaleCode>('en');
  const [drafts, setDrafts] = useState<Record<LocaleCode, GameTranslationDto>>(() => ({
    'zh-CN': buildInitialLocaleDto(game, 'zh-CN'),
    'zh-TW': buildInitialLocaleDto(game, 'zh-TW'),
    en: buildInitialLocaleDto(game, 'en'),
    vi: buildInitialLocaleDto(game, 'vi'),
  }));
  const [onlyAnnotated, setOnlyAnnotated] = useState(true);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);

  // Sync if parent refreshes game prop after AI translation
  useEffect(() => {
    setDrafts({
      'zh-CN': buildInitialLocaleDto(game, 'zh-CN'),
      'zh-TW': buildInitialLocaleDto(game, 'zh-TW'),
      en: buildInitialLocaleDto(game, 'en'),
      vi: buildInitialLocaleDto(game, 'vi'),
    });
  }, [game]);

  const flatNodes = useMemo(() => flattenMoveTree(game), [game]);
  const zhDraft = drafts['zh-CN'];
  const currentDraft = drafts[activeLocale];

  const visibleNodes = useMemo(() => {
    if (!onlyAnnotated) return flatNodes;
    const filtered = flatNodes.filter(
      (n) =>
        Boolean(zhDraft.comments[n.id]?.trim()) || Boolean(currentDraft.comments[n.id]?.trim()),
    );
    return filtered.length > 0 ? filtered : flatNodes.slice(0, 20);
  }, [flatNodes, onlyAnnotated, zhDraft.comments, currentDraft.comments]);

  const annotatedCount = useMemo(
    () => flatNodes.filter((n) => Boolean(zhDraft.comments[n.id]?.trim())).length,
    [flatNodes, zhDraft.comments],
  );

  const updateCurrent = (patch: Partial<GameTranslationDto>) => {
    setDrafts((prev) => ({
      ...prev,
      [activeLocale]: { ...prev[activeLocale], ...patch },
    }));
  };

  const updateNodeComment = (nodeId: string, text: string) => {
    setDrafts((prev) => {
      const nextComments = { ...prev[activeLocale].comments };
      if (text.trim()) {
        nextComments[nodeId] = text;
      } else {
        delete nextComments[nodeId];
      }
      return {
        ...prev,
        [activeLocale]: {
          ...prev[activeLocale],
          comments: nextComments,
        },
      };
    });
  };

  const handleSaveLocale = async (overrideStatus?: 'reviewed' | 'verified') => {
    if (saving) return;
    if (!currentDraft.title.trim()) {
      onNotify(`请填写 ${LOCALE_LABELS[activeLocale].short} 棋谱标题`, 'warning');
      return;
    }
    setSaving(true);
    try {
      const nextStatus =
        overrideStatus ??
        (activeLocale === 'zh-CN'
          ? 'verified'
          : currentDraft.status === 'verified'
            ? 'verified'
            : 'reviewed');
      await api.upsertPackGameI18n(packId, game.id, activeLocale, {
        ...currentDraft,
        status: nextStatus,
      });
      onNotify(`已保存「${game.title}」的 ${LOCALE_LABELS[activeLocale].short} 译文与着法注释`, 'success');
      await onSaved();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存棋谱译文失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAiTranslate = async (locales: LocaleCode[]) => {
    if (translating) return;
    setTranslating(true);
    try {
      const res = await api.triggerI18nTranslate({
        entityType: 'content_pack_game',
        entityId: game.id,
        targetLocales: locales,
        force: true,
      });
      if (res.failed > 0) {
        const firstErr = res.results.find((r) => r.error)?.error || '部分翻译失败';
        onNotify(`AI 翻译完成：成功 ${res.succeeded}，失败 ${res.failed}（${firstErr}）`, 'warning');
      } else {
        onNotify(`AI 翻译成功：已翻译棋谱元数据与 ${annotatedCount} 条着法注释`, 'success');
      }
      await onSaved();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI 翻译请求失败', 'error');
    } finally {
      setTranslating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`棋谱多语言与着法注释翻译 · ${game.title}`}
        className="flex h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--xq-border)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-[var(--xq-accent)] shrink-0" />
              <h3 className="text-[15px] font-semibold text-[var(--xq-text-primary)] truncate">
                棋谱四语言译文与着法注释 · {game.title}
              </h3>
            </div>
            <p className="mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
              所属谱包：{packTitle} · 招法树共 {flatNodes.length - 1} 个节点，源语种含 {annotatedCount} 条着法注释
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭着法注释翻译器"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Locale Switcher & AI Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/70 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {ALL_LOCALES.map((loc) => {
              const d = drafts[loc];
              const badge = getTranslationBadge(loc, Boolean(d.title.trim()), {
                status: d.status,
                isStale: d.isStale,
                updatedAt: d.updatedAt,
              });
              const active = activeLocale === loc;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setActiveLocale(loc)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer ${
                    active
                      ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] border border-[var(--xq-accent)]/40'
                      : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] border border-transparent'
                  }`}
                >
                  <span>{LOCALE_LABELS[loc].short}</span>
                  <span className={`rounded-full border px-1.5 text-[10px] ${badge.className}`}>
                    {badge.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {activeLocale !== 'zh-CN' && currentDraft.updatedAt ? (
              <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                更新于 {new Date(currentDraft.updatedAt).toLocaleString('zh-CN')}
              </span>
            ) : null}
            <button
              type="button"
              disabled={translating}
              onClick={() =>
                void handleAiTranslate(
                  activeLocale === 'zh-CN' ? TARGET_LOCALES : [activeLocale],
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-[12px] font-medium text-violet-300 hover:bg-violet-500/25 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {translating
                  ? 'AI 翻译中…'
                  : activeLocale === 'zh-CN'
                    ? 'AI 一键翻译三语种'
                    : `AI 翻译 ${LOCALE_LABELS[activeLocale].short}`}
              </span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Metadata section */}
          <div className="space-y-3">
            <h4 className="text-[13px] font-semibold text-[var(--xq-text-primary)]">
              对局元数据 ({LOCALE_LABELS[activeLocale].full})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="sm:col-span-2 lg:col-span-3 space-y-1">
                <span className="text-[var(--xq-text-muted)]">
                  标题{activeLocale !== 'zh-CN' && zhDraft.title ? `（源：${zhDraft.title}）` : ''}
                </span>
                <input
                  type="text"
                  value={currentDraft.title}
                  onChange={(e) => updateCurrent({ title: e.target.value })}
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[var(--xq-text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-muted)]">
                  红方{activeLocale !== 'zh-CN' && zhDraft.redPlayer ? `（源：${zhDraft.redPlayer}）` : ''}
                </span>
                <input
                  type="text"
                  value={currentDraft.redPlayer}
                  onChange={(e) => updateCurrent({ redPlayer: e.target.value })}
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[var(--xq-text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-muted)]">
                  黑方{activeLocale !== 'zh-CN' && zhDraft.blackPlayer ? `（源：${zhDraft.blackPlayer}）` : ''}
                </span>
                <input
                  type="text"
                  value={currentDraft.blackPlayer}
                  onChange={(e) => updateCurrent({ blackPlayer: e.target.value })}
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[var(--xq-text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-muted)]">
                  开局定式{activeLocale !== 'zh-CN' && zhDraft.openingTag ? `（源：${zhDraft.openingTag}）` : ''}
                </span>
                <input
                  type="text"
                  value={currentDraft.openingTag}
                  onChange={(e) => updateCurrent({ openingTag: e.target.value })}
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[var(--xq-text-primary)]"
                />
              </label>

              <label className="sm:col-span-2 space-y-1">
                <span className="text-[var(--xq-text-muted)]">
                  赛事名称{activeLocale !== 'zh-CN' && zhDraft.event ? `（源：${zhDraft.event}）` : ''}
                </span>
                <input
                  type="text"
                  value={currentDraft.event}
                  onChange={(e) => updateCurrent({ event: e.target.value })}
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[var(--xq-text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-muted)]">导读摘要</span>
                <input
                  type="text"
                  value={currentDraft.notes}
                  onChange={(e) => updateCurrent({ notes: e.target.value })}
                  className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[var(--xq-text-primary)]"
                />
              </label>
            </div>
          </div>

          {/* Node-by-node move comments section */}
          <div className="space-y-3 border-t border-[var(--xq-border)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[13px] font-semibold text-[var(--xq-text-primary)]">
                逐节点着法注释（稳定节点 ID 映射 · comments_json）
              </h4>
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--xq-text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyAnnotated}
                  onChange={(e) => setOnlyAnnotated(e.target.checked)}
                />
                <span>仅显示有注释节点（共 {annotatedCount} 条）</span>
              </label>
            </div>

            <div className="divide-y divide-[var(--xq-border)] rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60">
              {visibleNodes.map((node) => {
                const srcComment = zhDraft.comments[node.id] || '';
                const dstComment = currentDraft.comments[node.id] || '';
                return (
                  <div
                    key={node.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 items-start text-xs"
                  >
                    <div className="md:col-span-3 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-[var(--xq-accent)]">
                          {node.id}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--xq-text-primary)]">
                          {node.uci}
                        </span>
                        {node.isVariation && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-400">
                            变着
                          </span>
                        )}
                      </div>
                      {activeLocale !== 'zh-CN' && (
                        <div className="text-[11px] leading-relaxed text-[var(--xq-text-muted)]">
                          {srcComment || '（简体源无注释）'}
                        </div>
                      )}
                    </div>
                    <div className="md:col-span-9">
                      <textarea
                        rows={2}
                        value={dstComment}
                        onChange={(e) => updateNodeComment(node.id, e.target.value)}
                        placeholder={
                          activeLocale === 'zh-CN'
                            ? '输入简体中文着法评注…'
                            : `输入 ${LOCALE_LABELS[activeLocale].short} 译文评注…`
                        }
                        className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-5 py-3">
          <span className="text-[11px] text-[var(--xq-text-muted)]">
            保存后自动递增谱包版本号，客户端切语言后将按新版本拉取最新译文。
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--xq-border)] px-3.5 py-2 text-xs text-[var(--xq-text-secondary)] cursor-pointer"
            >
              关闭
            </button>
            {activeLocale !== 'zh-CN' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveLocale('verified')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>保存并审定</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveLocale()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? '保存中…' : `保存 ${LOCALE_LABELS[activeLocale].short}`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
