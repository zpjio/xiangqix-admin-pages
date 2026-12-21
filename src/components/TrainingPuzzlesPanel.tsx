import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileJson,
  FileUp,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type {
  BatchPreviewTrainingPuzzlesResponse,
  ToastItem,
  TrainingPuzzleItem,
  TrainingPuzzleKind,
  UpsertTrainingPuzzleInput,
} from '../types/admin';
import { ConfirmDialog } from './ConfirmDialog';

interface TrainingPuzzlesPanelProps {
  api: AdminApiClient;
  items: TrainingPuzzleItem[];
  loading: boolean;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onReload: () => Promise<void>;
  onDataMutated: () => void;
  onPreviewBoard: (target: {
    title: string;
    subtitle?: string;
    hint?: string;
    fen: string;
    moves?: string[];
  }) => void;
}

const KIND_META: Record<TrainingPuzzleKind, { label: string; badgeClass: string }> = {
  tactic: {
    label: '杀法百科',
    badgeClass: 'text-[var(--xq-crimson)] bg-[var(--xq-crimson-soft)] border-[var(--xq-crimson)]/30',
  },
  endgame: {
    label: '残局定式',
    badgeClass: 'text-[var(--xq-jade)] bg-[var(--xq-jade-soft)] border-[var(--xq-jade)]/30',
  },
  blindfold: {
    label: '盲棋心算',
    badgeClass: 'text-[var(--xq-accent)] bg-[var(--xq-accent-soft)] border-[var(--xq-accent)]/30',
  },
  anti_trap: {
    label: '反陷阱',
    badgeClass: 'text-[var(--xq-amber)] bg-[var(--xq-amber-soft)] border-[var(--xq-amber)]/30',
  },
  daily: {
    label: '每日精选',
    badgeClass: 'text-[var(--xq-text-secondary)] bg-[var(--xq-bg-elevated)] border-[var(--xq-border-strong)]',
  },
};

function parseTrainingPuzzleJson(raw: string): UpsertTrainingPuzzleInput[] | null {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) return parsed as UpsertTrainingPuzzleInput[];
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as { items?: unknown; puzzles?: unknown };
    if (Array.isArray(obj.items)) return obj.items as UpsertTrainingPuzzleInput[];
    if (Array.isArray(obj.puzzles)) return obj.puzzles as UpsertTrainingPuzzleInput[];
  }
  return null;
}

export function TrainingPuzzlesPanel({
  api,
  items,
  loading,
  onNotify,
  onReload,
  onDataMutated,
  onPreviewBoard,
}: TrainingPuzzlesPanelProps) {
  const [kindFilter, setKindFilter] = useState<'all' | TrainingPuzzleKind>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'pro'>('all');
  const [query, setQuery] = useState('');

  const [showImporter, setShowImporter] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [previewResult, setPreviewResult] = useState<BatchPreviewTrainingPuzzlesResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TrainingPuzzleItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const kindCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length };
    for (const it of items) {
      counts[it.kind] = (counts[it.kind] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
      if (tierFilter !== 'all' && it.accessTier !== tierFilter) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.itemKey.toLowerCase().includes(q) ||
        it.categoryLabel.toLowerCase().includes(q) ||
        it.packTag.toLowerCase().includes(q)
      );
    });
  }, [items, kindFilter, tierFilter, query]);

  const parseInputOrNotify = (): UpsertTrainingPuzzleInput[] | null => {
    const raw = jsonText.trim();
    if (!raw) {
      onNotify('请先粘贴 JSON 内容或选择本地 JSON 文件', 'warning');
      return null;
    }
    try {
      const list = parseTrainingPuzzleJson(raw);
      if (!list || list.length === 0) {
        onNotify('未检测到有效的题库数组（需为 { "items": [...] } 或 [...]）', 'warning');
        return null;
      }
      return list;
    } catch {
      onNotify('JSON 语法解析失败，请检查括号、引号与逗号格式', 'error');
      return null;
    }
  };

  const handleFileUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setJsonText(text);
      setPreviewResult(null);
      onNotify(`已载入文件「${file.name}」，可先点击「服务端棋规预检」校验合法性`, 'info');
    };
    reader.onerror = () => onNotify('读取文件失败', 'error');
    reader.readAsText(file, 'utf-8');
  };

  const handlePreviewImport = async () => {
    const list = parseInputOrNotify();
    if (!list) return;
    setPreviewing(true);
    try {
      const res = await api.previewTrainingPuzzles(list);
      setPreviewResult(res);
      if (res.invalidCount === 0) {
        onNotify(`预检通过：全部 ${res.validCount} 题局面与着法合法，可安全导入`, 'success');
      } else {
        onNotify(`预检发现 ${res.invalidCount} 题异常（通过 ${res.validCount}/${res.total}），请先修正后再导入`, 'warning');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '服务端预检失败', 'error');
    } finally {
      setPreviewing(false);
    }
  };

  const handleConfirmImport = async () => {
    const list = parseInputOrNotify();
    if (!list) return;
    setImporting(true);
    try {
      const res = await api.importTrainingPuzzles(list);
      onNotify(`批量导入成功：共入库/更新 ${res.imported} 题（最新版本号 v${res.latestVersion}）`, 'success');
      setJsonText('');
      setPreviewResult(null);
      setShowImporter(false);
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批量导入专项训练题库失败', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleToggleActive = async (item: TrainingPuzzleItem) => {
    setBusyKey(item.itemKey);
    try {
      await api.upsertTrainingPuzzle({
        itemKey: item.itemKey,
        kind: item.kind,
        title: item.title,
        category: item.category,
        categoryLabel: item.categoryLabel,
        fen: item.fen,
        solutionIccs: item.solutionIccs,
        meta: item.meta,
        accessTier: item.accessTier,
        packTag: item.packTag,
        minClientVersion: item.minClientVersion ?? null,
        sortOrder: item.sortOrder,
        isActive: !item.isActive,
      });
      onNotify(item.isActive ? `已停用「${item.title}」` : `已启用「${item.title}」`, 'success');
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新题目状态失败', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleTier = async (item: TrainingPuzzleItem) => {
    const nextTier = item.accessTier === 'pro' ? 'free' : 'pro';
    setBusyKey(item.itemKey);
    try {
      await api.upsertTrainingPuzzle({
        itemKey: item.itemKey,
        kind: item.kind,
        title: item.title,
        category: item.category,
        categoryLabel: item.categoryLabel,
        fen: item.fen,
        solutionIccs: item.solutionIccs,
        meta: item.meta,
        accessTier: nextTier,
        packTag: item.packTag,
        minClientVersion: item.minClientVersion ?? null,
        sortOrder: item.sortOrder,
        isActive: item.isActive,
      });
      onNotify(`已将「${item.title}」调整为${nextTier === 'pro' ? '会员 Pro' : '免费 Free'}`, 'success');
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '切换权限层级失败', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteTrainingPuzzle(deleteTarget.itemKey);
      onNotify(`已删除「${deleteTarget.title}」`, 'success');
      setDeleteTarget(null);
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '删除题目失败', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
              云端专项训练题库
            </h3>
            <p className="mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
              按栏目（杀法百科 / 残局定式 / 盲棋心算 / 反陷阱）与权限层级（Free / Pro）统一下发至移动端专项训练。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowImporter((v) => !v)}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 py-2 text-[13px] font-medium text-[var(--xq-accent-fg)] hover:opacity-95 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{showImporter ? '收起批量导入' : '批量导入 JSON 题库'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'all', label: '全部栏目' },
              { key: 'tactic', label: '杀法百科' },
              { key: 'endgame', label: '残局定式' },
              { key: 'blindfold', label: '盲棋心算' },
              { key: 'anti_trap', label: '反陷阱' },
              { key: 'daily', label: '每日精选' },
            ] as const
          ).map((opt) => {
            const active = kindFilter === opt.key;
            const cnt = kindCounts[opt.key] || 0;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setKindFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  active
                    ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                <span>{opt.label}</span>
                <span className="font-mono-num text-[11px] opacity-80">{cnt}</span>
              </button>
            );
          })}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 text-[12px]">
              {(
                [
                  { key: 'all', label: '全部权限' },
                  { key: 'free', label: '免费' },
                  { key: 'pro', label: 'Pro' },
                ] as const
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTierFilter(t.key)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    tierFilter === t.key
                      ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)]'
                      : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--xq-text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索标题 / itemKey / 标签"
                className="min-h-[34px] w-48 sm:w-56 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-8 pr-2.5 text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {showImporter && (
          <div className="rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--xq-text-primary)]">
                <FileJson className="h-4 w-4 text-[var(--xq-accent)]" />
                <span>支持上传或粘贴 &#123; &quot;items&quot;: [...] &#125; 或 [...]（单次 1~200 题，导入前由服务端棋规引擎严格校验）</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    handleFileUpload(e.target.files?.[0] || null);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>选择 JSON 文件</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowImporter(false);
                    setPreviewResult(null);
                  }}
                  className="rounded-md p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
                  aria-label="关闭导入面板"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setPreviewResult(null);
              }}
              rows={7}
              placeholder='粘贴 cloud-training-puzzles-pack-v1.json 内容，例如：{ "items": [ { "itemKey": "...", "kind": "tactic", "title": "...", "fen": "...", "solutionIccs": ["..."], "accessTier": "free" } ] }'
              className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-3 font-mono text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
            />

            {previewResult && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-[12px] space-y-2 ${
                  previewResult.invalidCount === 0
                    ? 'border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                    : 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  {previewResult.invalidCount === 0 ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    预检结果：共 {previewResult.total} 题，通过 {previewResult.validCount} 题，异常 {previewResult.invalidCount} 题
                  </span>
                </div>
                {previewResult.invalidCount > 0 && (
                  <ul className="list-disc pl-5 space-y-1 text-[11px]">
                    {previewResult.results
                      .filter((r) => !r.valid)
                      .slice(0, 8)
                      .map((r) => (
                        <li key={r.itemKey}>
                          <span className="font-mono">{r.itemKey}</span>（{r.title}）：{r.error || '校验未通过'}
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={previewing || importing}
                onClick={handlePreviewImport}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{previewing ? '预检中…' : '服务端棋规预检（不入库）'}</span>
              </button>
              <button
                type="button"
                disabled={importing || previewing}
                onClick={handleConfirmImport}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--xq-accent-fg)] hover:opacity-95 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{importing ? '导入中…' : '确认批量导入'}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
            正在加载云端专项训练题库…
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Sparkles className="mx-auto h-6 w-6 text-[var(--xq-text-muted)] opacity-70" />
            <p className="text-[13px] text-[var(--xq-text-secondary)]">
              {items.length === 0 ? '云端专项训练题库暂无题目，请点击上方「批量导入 JSON 题库」导入。' : '当前筛选条件下没有匹配的题目。'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[11px] font-medium text-[var(--xq-text-muted)]">
                  <th className="px-4 py-2.5">题目 / Key</th>
                  <th className="px-3 py-2.5">栏目与分类</th>
                  <th className="px-3 py-2.5">权限</th>
                  <th className="px-3 py-2.5">正解步数</th>
                  <th className="px-3 py-2.5">专题包</th>
                  <th className="px-3 py-2.5">状态</th>
                  <th className="px-4 py-2.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)] text-[13px]">
                {filteredItems.map((item) => {
                  const km = KIND_META[item.kind] || KIND_META.tactic;
                  const isBusy = busyKey === item.itemKey;
                  return (
                    <tr key={item.itemKey} className="hover:bg-[var(--xq-bg-canvas)]/60">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--xq-text-primary)]">{item.title}</div>
                        <div className="font-mono text-[11px] text-[var(--xq-text-muted)]">{item.itemKey}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${km.badgeClass}`}>
                          {km.label}
                        </span>
                        {item.categoryLabel && (
                          <span className="ml-1.5 text-[12px] text-[var(--xq-text-secondary)]">
                            {item.categoryLabel}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleTier(item)}
                          title="点击切换 Free / Pro"
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                            item.accessTier === 'pro'
                              ? 'border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
                              : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)]'
                          }`}
                        >
                          {item.accessTier === 'pro' ? 'Pro 会员' : 'Free 免费'}
                        </button>
                      </td>
                      <td className="px-3 py-3 font-mono-num text-[12px] text-[var(--xq-text-secondary)] whitespace-nowrap">
                        {item.solutionIccs.length} 半步
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-[var(--xq-text-muted)] whitespace-nowrap">
                        {item.packTag || '—'}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`text-[12px] font-medium ${
                            item.isActive ? 'text-[var(--xq-jade)]' : 'text-[var(--xq-text-muted)]'
                          }`}
                        >
                          {item.isActive ? '已上架' : '已停用'}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewBoard({
                                title: item.title,
                                subtitle: `${km.label} · ${item.categoryLabel || item.category} · ${item.accessTier.toUpperCase()}`,
                                hint:
                                  typeof item.meta?.drillHint === 'string'
                                    ? item.meta.drillHint
                                    : typeof item.meta?.keyPrinciple === 'string'
                                      ? item.meta.keyPrinciple
                                      : typeof item.meta?.principle === 'string'
                                        ? item.meta.principle
                                        : typeof item.meta?.promptText === 'string'
                                          ? item.meta.promptText
                                          : undefined,
                                fen: item.fen,
                                moves: item.solutionIccs,
                              })
                            }
                            className="rounded-md p-1.5 text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
                            title="棋盘预览"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(item)}
                            className="rounded-md p-1.5 text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)] disabled:opacity-50"
                            title={item.isActive ? '停用题目' : '启用题目'}
                          >
                            {item.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeleteTarget(item)}
                            className="rounded-md p-1.5 text-[var(--xq-text-muted)] hover:bg-[var(--xq-crimson-soft)] hover:text-[var(--xq-crimson)] disabled:opacity-50"
                            title="删除题目"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除云端专项训练题"
        description={deleteTarget ? `确认永久删除「${deleteTarget.title}」（${deleteTarget.itemKey}）吗？` : ''}
        impacts={[
          '删除后移动端下次刷新云端题库时将不再展示该题。',
          '如需临时下架，建议使用「停用」操作。',
        ]}
        danger
        confirmLabel="确认删除"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
