import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  Eye,
  FileJson,
  FileUp,
  Languages,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import {
  ALL_LOCALES,
  TARGET_LOCALES,
  type BatchPreviewTrainingPuzzlesResponse,
  type DifficultyCode,
  type LocaleCode,
  type ToastItem,
  type TrainingPuzzleItem,
  type TrainingPuzzleKind,
  type TrainingPuzzleTranslationDto,
  type UpsertTrainingPuzzleInput,
} from '../types/admin';
import { ConfirmDialog } from './ConfirmDialog';
import { BatchTranslateModal } from './BatchTranslateModal';
import {
  LocaleTabsEditor,
  LOCALE_LABELS,
  getTranslationBadge,
  type LocaleFieldSpec,
  type LocaleMetaStatus,
  type LocaleRecordValue,
} from './LocaleTabsEditor';
import {
  BATCH_AUDIT_BUDGET,
  SINGLE_AUDIT_BUDGET,
  SMALL_BATCH_AUTO_AUDIT_LIMIT,
  wasmAuditClient,
  type PuzzleAuditReport,
} from '../lib/wasmEngineAudit';
import { ResponsiveDrawer } from './ResponsiveDrawer';
import {
  BatchAuditSummaryBox,
  SinglePuzzleAuditCard,
  WasmAuditBar,
  useWasmEngineStatus,
  type BatchAuditBulkAction,
} from './WasmAuditBar';
import { XiangqiMiniBoard } from './XiangqiMiniBoard';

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

const PAGE_SIZE = 50;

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
  gauntlet: {
    label: '破阵图',
    badgeClass: 'text-[var(--xq-amber)] bg-[var(--xq-amber-soft)] border-[var(--xq-amber)]/40',
  },
  assessment: {
    label: '棋力评测',
    badgeClass: 'text-[var(--xq-jade)] bg-[var(--xq-jade-soft)] border-[var(--xq-jade)]/40',
  },
};

const GAUNTLET_REALM_OPTIONS = [
  { key: 'realm_1_qi', shortLabel: '一境·炼气', label: '第一境 · 炼气（初窥门径）', order: 1, minElo: 0 },
  { key: 'realm_2_foundation', shortLabel: '二境·筑基', label: '第二境 · 筑基（稳守阵脚）', order: 2, minElo: 1150 },
  { key: 'realm_3_core', shortLabel: '三境·结丹', label: '第三境 · 结丹（杀机初成）', order: 3, minElo: 1320 },
  { key: 'realm_4_nascent', shortLabel: '四境·元婴', label: '第四境 · 元婴（中局化境）', order: 4, minElo: 1520 },
  { key: 'realm_5_deity', shortLabel: '五境·化神', label: '第五境 · 化神（纵横楚汉）', order: 5, minElo: 1800 },
] as const;

function getGauntletRealmKey(item: TrainingPuzzleItem): string {
  const m = item.meta;
  if (m && typeof m.realmKey === 'string' && m.realmKey.trim()) return m.realmKey.trim();
  return item.category || 'realm_1_qi';
}

function getGauntletNodeKey(item: TrainingPuzzleItem): string {
  const m = item.meta;
  if (m && typeof m.nodeKey === 'string' && m.nodeKey.trim()) return m.nodeKey.trim();
  return item.itemKey;
}

function getGauntletNodeOrder(item: TrainingPuzzleItem): number {
  const m = item.meta;
  if (m && typeof m.nodeOrder === 'number' && Number.isFinite(m.nodeOrder)) {
    return Math.max(1, Math.round(m.nodeOrder));
  }
  return Math.max(1, item.sortOrder || 1);
}

const GAUNTLET_SLOT_OPTIONS = [
  { key: 'anti_trap', label: '避坑关 (anti_trap)' },
  { key: 'tactic', label: '杀法关 (tactic)' },
  { key: 'endgame', label: '残局关 (endgame)' },
  { key: 'nemesis', label: '心魔关 (nemesis)' },
  { key: 'boss', label: '镇关关 (boss)' },
] as const;

const INPUT_CLS =
  'w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none';

function parseTrainingPuzzleJson(raw: string): UpsertTrainingPuzzleInput[] | null {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) return parsed as UpsertTrainingPuzzleInput[];
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as {
      items?: unknown;
      puzzles?: unknown;
      itemsByLocale?: Record<string, Array<Record<string, unknown>>>;
    };
    if (Array.isArray(obj.items)) return obj.items as UpsertTrainingPuzzleInput[];
    if (Array.isArray(obj.puzzles)) return obj.puzzles as UpsertTrainingPuzzleInput[];
    // Support 4-locale seed bundle exported by `scripts/export-gauntlet-seed-json.mjs`
    if (obj.itemsByLocale && typeof obj.itemsByLocale === 'object') {
      const zhList = obj.itemsByLocale['zh-CN'];
      if (!Array.isArray(zhList) || zhList.length === 0) return null;
      const byKey = new Map<string, UpsertTrainingPuzzleInput>();
      for (const rawItem of zhList) {
        const itemKey = String(rawItem.itemKey || '').trim();
        if (!itemKey) continue;
        const rawMeta =
          rawItem.meta && typeof rawItem.meta === 'object'
            ? (rawItem.meta as Record<string, unknown>)
            : {};
        const baseMeta: Record<string, unknown> = {};
        const zhMeta: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(rawMeta)) {
          if (LOCALIZED_META_KEYS.has(k)) zhMeta[k] = v;
          else baseMeta[k] = v;
        }
        const catLabel = String(rawItem.categoryLabel || zhMeta.badgeLabel || '');
        if (catLabel) zhMeta.categoryLabel = catLabel;
        byKey.set(itemKey, {
          itemKey,
          kind: (rawItem.kind as TrainingPuzzleKind) || 'gauntlet',
          title: String(rawItem.title || ''),
          category: String(rawItem.category || baseMeta.realmKey || ''),
          categoryLabel: catLabel,
          difficulty: String(rawItem.difficulty || 'intermediate'),
          fen: String(rawItem.fen || ''),
          solutionIccs: Array.isArray(rawItem.solutionIccs)
            ? rawItem.solutionIccs.map((s) => String(s))
            : [],
          meta: baseMeta,
          translations: {
            'zh-CN': {
              title: String(rawItem.title || ''),
              meta: zhMeta,
              status: 'verified',
            },
          },
          accessTier: rawItem.accessTier === 'pro' ? 'pro' : 'free',
          packTag: String(rawItem.packTag || ''),
          sortOrder: typeof rawItem.sortOrder === 'number' ? rawItem.sortOrder : 0,
          isActive: rawItem.isActive !== false,
        });
      }
      for (const loc of TARGET_LOCALES) {
        const locList = obj.itemsByLocale[loc];
        if (!Array.isArray(locList)) continue;
        for (const rawItem of locList) {
          const itemKey = String(rawItem.itemKey || '').trim();
          const target = byKey.get(itemKey);
          if (!target || !target.translations) continue;
          const rawMeta =
            rawItem.meta && typeof rawItem.meta === 'object'
              ? (rawItem.meta as Record<string, unknown>)
              : {};
          const locMeta: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(rawMeta)) {
            if (LOCALIZED_META_KEYS.has(k)) locMeta[k] = v;
          }
          const catLabel = String(rawItem.categoryLabel || locMeta.badgeLabel || '');
          if (catLabel) locMeta.categoryLabel = catLabel;
          target.translations[loc] = {
            title: String(rawItem.title || ''),
            meta: locMeta,
            status: 'verified',
          };
        }
      }
      return Array.from(byKey.values());
    }
  }
  return null;
}

const TRAINING_LOCALE_FIELDS: LocaleFieldSpec[] = [
  { key: 'title', label: '题目标题', placeholder: '输入对应语种题目标题', requiredInSource: true },
  { key: 'categoryLabel', label: '分类展示名 (categoryLabel)', placeholder: '如：车杀体系 / Chariot Mates' },
  { key: 'drillHint', label: '练习提示 / 要诀 (drillHint)', placeholder: '选填，输入提示或要诀', multiline: true, rows: 2 },
];

const GAUNTLET_LOCALE_FIELDS: LocaleFieldSpec[] = [
  { key: 'title', label: '关卡标题', placeholder: '如：白脸借帅 · 沉底绝杀', requiredInSource: true },
  { key: 'badgeLabel', label: '关卡标签 (badgeLabel)', placeholder: '如：1步破阵 / 1-Move Mate' },
  { key: 'hook', label: '阵前引语 (hook)', placeholder: '一句吸引玩家落子的提问或背景' },
  { key: 'hintDirection', label: '免费提示方向 (hintDirection)', placeholder: '连错 2 次后自动展示的思路引导', multiline: true, rows: 2 },
  { key: 'takeaway', label: '破阵要诀 (takeaway)', placeholder: '通关后总结的核心棋理', multiline: true, rows: 2 },
];

const LOCALIZED_META_KEYS = new Set([
  'categoryLabel',
  'drillHint',
  'mnemonic',
  'keyRoles',
  'demoNotes',
  'keyPrinciple',
  'goalLabel',
  'openingFamily',
  'trapName',
  'tag',
  'badMoveLabel',
  'badReason',
  'bestMoveLabel',
  'bestReason',
  'principle',
  'trapSummary',
  'description',
  'promptText',
  'badgeLabel',
  'hook',
  'hintDirection',
  'takeaway',
  'realmTitle',
  'realmSubtitle',
  'realmStampText',
]);

function getPuzzleDisplayTitle(item: TrainingPuzzleItem): string {
  return item.title || item.translations?.['zh-CN']?.title || item.itemKey;
}

function getPuzzleCategoryLabel(item: TrainingPuzzleItem): string {
  if (item.categoryLabel) return item.categoryLabel;
  const zhMeta = item.translations?.['zh-CN']?.meta;
  return typeof zhMeta?.categoryLabel === 'string' ? zhMeta.categoryLabel : '';
}

function extractHint(meta: Record<string, unknown> | undefined): string {
  if (!meta) return '';
  for (const k of ['hintDirection', 'drillHint', 'keyPrinciple', 'principle', 'promptText']) {
    if (typeof meta[k] === 'string' && meta[k]) return meta[k] as string;
  }
  return '';
}

function normalizeDifficulty(raw?: string): DifficultyCode {
  switch ((raw || '').trim().toLowerCase()) {
    case 'basic':
    case 'beginner':
    case 'easy':
    case '初阶':
      return 'basic';
    case 'hard':
    case '高阶':
      return 'hard';
    case 'master':
    case '大师':
      return 'master';
    default:
      return 'intermediate';
  }
}

function buildLocaleValuesFromItem(item: TrainingPuzzleItem): Record<LocaleCode, LocaleRecordValue> {
  const out = {} as Record<LocaleCode, LocaleRecordValue>;
  for (const loc of ALL_LOCALES) {
    const tr = item.translations?.[loc];
    const meta = (tr?.meta && typeof tr.meta === 'object' ? tr.meta : undefined) ?? (loc === 'zh-CN' ? item.meta : undefined);
    const title = tr?.title || (loc === 'zh-CN' ? getPuzzleDisplayTitle(item) : '');
    const categoryLabel =
      typeof meta?.categoryLabel === 'string'
        ? meta.categoryLabel
        : loc === 'zh-CN'
          ? getPuzzleCategoryLabel(item)
          : '';
    const drillHint = typeof meta?.drillHint === 'string' ? meta.drillHint : loc === 'zh-CN' ? extractHint(item.meta) : '';
    const badgeLabel = typeof meta?.badgeLabel === 'string' ? meta.badgeLabel : categoryLabel;
    const hook = typeof meta?.hook === 'string' ? meta.hook : '';
    const hintDirection = typeof meta?.hintDirection === 'string' ? meta.hintDirection : '';
    const takeaway = typeof meta?.takeaway === 'string' ? meta.takeaway : '';
    out[loc] = { title, categoryLabel, drillHint, badgeLabel, hook, hintDirection, takeaway };
  }
  return out;
}

function buildLocaleStatusesFromItem(item: TrainingPuzzleItem): Partial<Record<LocaleCode, LocaleMetaStatus>> {
  const out: Partial<Record<LocaleCode, LocaleMetaStatus>> = {};
  for (const loc of ALL_LOCALES) {
    const tr = item.translations?.[loc];
    if (tr) {
      out[loc] = { status: tr.status, isStale: tr.isStale, updatedAt: tr.updatedAt };
    }
  }
  return out;
}

function itemToUpsertInput(item: TrainingPuzzleItem): UpsertTrainingPuzzleInput {
  const zhTitle = getPuzzleDisplayTitle(item);
  const zhCatLabel = getPuzzleCategoryLabel(item);
  const translations: Record<string, TrainingPuzzleTranslationDto> = {};
  if (item.translations) {
    for (const [loc, tr] of Object.entries(item.translations)) {
      translations[loc] = {
        title: tr.title,
        meta: tr.meta ? { ...tr.meta } : {},
      };
    }
  }
  if (!translations['zh-CN']) {
    const zhMeta: Record<string, unknown> = {};
    if (item.meta) {
      for (const [k, v] of Object.entries(item.meta)) {
        if (LOCALIZED_META_KEYS.has(k)) zhMeta[k] = v;
      }
    }
    if (zhCatLabel && !zhMeta.categoryLabel) zhMeta.categoryLabel = zhCatLabel;
    translations['zh-CN'] = { title: zhTitle, meta: zhMeta };
  }
  const baseMeta: Record<string, unknown> = {};
  if (item.meta) {
    for (const [k, v] of Object.entries(item.meta)) {
      if (!LOCALIZED_META_KEYS.has(k)) baseMeta[k] = v;
    }
  }
  return {
    itemKey: item.itemKey,
    kind: item.kind,
    title: zhTitle,
    category: item.category,
    categoryLabel: zhCatLabel,
    difficulty: normalizeDifficulty(item.difficulty),
    fen: item.fen,
    solutionIccs: item.solutionIccs,
    meta: baseMeta,
    translations,
    accessTier: item.accessTier,
    packTag: item.packTag,
    minClientVersion: item.minClientVersion ?? null,
    sortOrder: item.sortOrder,
    isActive: item.isActive,
  };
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
  const [realmFilter, setRealmFilter] = useState<'all' | string>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'pro'>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  // Batch selection
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);

  // Batch JSON importer
  const [showImporter, setShowImporter] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [translateModalOpen, setTranslateModalOpen] = useState(false);
  const [translateInitialScope, setTranslateInitialScope] = useState<'selected' | '20' | undefined>(undefined);
  const [previewResult, setPreviewResult] = useState<BatchPreviewTrainingPuzzlesResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Browser WASM deep quality audit (MultiPV=2)
  const wasmStatus = useWasmEngineStatus();
  const [autoAuditSmallBatch, setAutoAuditSmallBatch] = useState(true);
  const [batchAuditing, setBatchAuditing] = useState(false);
  const [batchAuditDone, setBatchAuditDone] = useState(0);
  const [batchAuditTotal, setBatchAuditTotal] = useState(0);
  const [batchAuditReports, setBatchAuditReports] = useState<PuzzleAuditReport[]>([]);
  const [pendingHighRiskImport, setPendingHighRiskImport] = useState<{
    list: UpsertTrainingPuzzleInput[];
    highCount: number;
  } | null>(null);
  const batchAuditAbortRef = useRef(false);

  // Batch delete
  const [batchDeleteTargets, setBatchDeleteTargets] = useState<TrainingPuzzleItem[] | null>(null);
  const [batchDeleting, setBatchDeleting] = useState(false);

  // Historical library deep audit
  const [historyAuditing, setHistoryAuditing] = useState(false);
  const [historyAuditDone, setHistoryAuditDone] = useState(0);
  const [historyAuditTotal, setHistoryAuditTotal] = useState(0);
  const [historyAuditReports, setHistoryAuditReports] = useState<PuzzleAuditReport[]>([]);
  const historyAuditAbortRef = useRef(false);

  const historyAuditByKey = useMemo(
    () => new Map(historyAuditReports.map((r) => [r.itemKey, r])),
    [historyAuditReports],
  );

  const [singleAuditRunning, setSingleAuditRunning] = useState(false);
  const [singleAuditReport, setSingleAuditReport] = useState<PuzzleAuditReport | null>(null);
  const [pendingHighRiskSave, setPendingHighRiskSave] = useState(false);
  const singleAuditSeqRef = useRef(0);

  // Single-item edit drawer
  const [editItem, setEditItem] = useState<TrainingPuzzleItem | null>(null);
  const [editLocaleValues, setEditLocaleValues] = useState<Record<LocaleCode, LocaleRecordValue>>({
    'zh-CN': { title: '', categoryLabel: '', drillHint: '' },
    'zh-TW': { title: '', categoryLabel: '', drillHint: '' },
    en: { title: '', categoryLabel: '', drillHint: '' },
    vi: { title: '', categoryLabel: '', drillHint: '' },
  });
  const [editKind, setEditKind] = useState<TrainingPuzzleKind>('tactic');
  const [editDifficulty, setEditDifficulty] = useState<DifficultyCode>('intermediate');
  const [editCategory, setEditCategory] = useState('');
  const [editPackTag, setEditPackTag] = useState('');
  const [editTier, setEditTier] = useState<'free' | 'pro'>('free');
  const [editSortOrder, setEditSortOrder] = useState('0');
  const [editActive, setEditActive] = useState(true);
  const [editFen, setEditFen] = useState('');
  const [editMovesText, setEditMovesText] = useState('');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [editItemKeyInput, setEditItemKeyInput] = useState('');
  const [editGauntletRealmKey, setEditGauntletRealmKey] = useState('realm_1_qi');
  const [editGauntletNodeKey, setEditGauntletNodeKey] = useState('');
  const [editGauntletNodeOrder, setEditGauntletNodeOrder] = useState('1');
  const [editGauntletSlotType, setEditGauntletSlotType] = useState('tactic');
  const [editGauntletPieceChar, setEditGauntletPieceChar] = useState('車');
  const [editGauntletVerifyMode, setEditGauntletVerifyMode] = useState<'mate' | 'tactic'>('mate');
  const [editGauntletSparringRounds, setEditGauntletSparringRounds] = useState('0');
  const [editAcceptedFirstMove, setEditAcceptedFirstMove] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Server-side deep audit, diversity report & user issue reports queue
  const [serverReauditing, setServerReauditing] = useState(false);
  const [diversityReport, setDiversityReport] = useState<import('../types/admin').GauntletDiversityReport | null>(null);
  const [showReportsQueue, setShowReportsQueue] = useState(false);
  const [puzzleReports, setPuzzleReports] = useState<import('../types/admin').PuzzleQualityReportItem[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);

  const handleServerReaudit = async () => {
    setServerReauditing(true);
    try {
      const res = await api.reauditTrainingPuzzles({
        kind: kindFilter === 'all' ? undefined : kindFilter,
        quarantineFailed: false,
      });
      if (res.gauntletDiversity) setDiversityReport(res.gauntletDiversity);
      onNotify(
        `服务端重审完成：通过 ${res.passCount} / 预警 ${res.warnCount} / 高危 ${res.highCount}（NNUE: ${res.nnueLoaded ? res.nnueFingerprint || '已加载' : '未配置'}）`,
        res.highCount > 0 ? 'warning' : 'success',
      );
      await onReload();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '服务端重审失败', 'error');
    } finally {
      setServerReauditing(false);
    }
  };

  const handleToggleDiversityReport = async () => {
    if (diversityReport) {
      setDiversityReport(null);
      return;
    }
    try {
      const rep = await api.getGauntletDiversityReport();
      setDiversityReport(rep);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '获取破阵图多样性体检失败', 'error');
    }
  };

  const handleLoadReports = async () => {
    setLoadingReports(true);
    try {
      const res = await api.getPuzzleQualityReports('open');
      setPuzzleReports(res.reports || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载错题举报队列失败', 'error');
    } finally {
      setLoadingReports(false);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    action: 'resolve' | 'dismiss' | 'deactivate',
  ) => {
    try {
      const res = await api.resolvePuzzleQualityReport(reportId, action);
      onNotify(
        action === 'deactivate'
          ? `已下架熔断（tombstone=${res.deactivated ? '生效' : '未找到题目'}）`
          : action === 'dismiss'
            ? '已忽略该举报'
            : '已标记为已处理',
        'success',
      );
      await handleLoadReports();
      if (action === 'deactivate') await onReload();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '处理举报失败', 'error');
    }
  };

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TrainingPuzzleItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (kindFilter !== 'gauntlet' && realmFilter !== 'all') {
      setRealmFilter('all');
    }
  }, [kindFilter, realmFilter]);

  useEffect(() => {
    setPage(1);
    setSelectedKeys(new Set());
  }, [kindFilter, realmFilter, tierFilter, activeFilter, query]);

  const kindCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length };
    for (const it of items) {
      counts[it.kind] = (counts[it.kind] || 0) + 1;
    }
    return counts;
  }, [items]);

  const gauntletStats = useMemo(() => {
    const poolByNodeKey = new Map<string, TrainingPuzzleItem[]>();
    const realmNodesMap = new Map<string, Set<string>>();
    const realmPuzzleCounts = new Map<string, number>();
    const gauntletItems = items
      .filter((it) => it.kind === 'gauntlet')
      .sort((a, b) => a.sortOrder - b.sortOrder || a.itemKey.localeCompare(b.itemKey));

    for (const it of gauntletItems) {
      const rk = getGauntletRealmKey(it);
      const nk = getGauntletNodeKey(it);
      realmPuzzleCounts.set(rk, (realmPuzzleCounts.get(rk) || 0) + 1);
      if (!realmNodesMap.has(rk)) realmNodesMap.set(rk, new Set());
      realmNodesMap.get(rk)!.add(nk);
      const list = poolByNodeKey.get(nk) || [];
      list.push(it);
      poolByNodeKey.set(nk, list);
    }

    const nodesByRealm = new Map<
      string,
      Array<{
        nodeKey: string;
        nodeOrder: number;
        slotType: string;
        pieceChar: string;
        title: string;
        count: number;
      }>
    >();
    for (const [nk, list] of poolByNodeKey.entries()) {
      const primary = list[0];
      const rk = getGauntletRealmKey(primary);
      const m = primary.meta || {};
      const arr = nodesByRealm.get(rk) || [];
      arr.push({
        nodeKey: nk,
        nodeOrder: getGauntletNodeOrder(primary),
        slotType: typeof m.slotType === 'string' && m.slotType ? m.slotType : 'tactic',
        pieceChar: typeof m.pieceChar === 'string' && m.pieceChar ? m.pieceChar : '車',
        title: getPuzzleDisplayTitle(primary),
        count: list.length,
      });
      nodesByRealm.set(rk, arr);
    }
    for (const arr of nodesByRealm.values()) {
      arr.sort((a, b) => a.nodeOrder - b.nodeOrder || a.nodeKey.localeCompare(b.nodeKey));
    }

    return {
      poolByNodeKey,
      realmNodesMap,
      realmPuzzleCounts,
      nodesByRealm,
      totalPuzzles: gauntletItems.length,
      totalNodes: poolByNodeKey.size,
    };
  }, [items]);

  const activeCounts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    for (const it of items) {
      if (it.isActive) active += 1;
      else inactive += 1;
    }
    return { active, inactive };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
      if (kindFilter === 'gauntlet' && realmFilter !== 'all' && getGauntletRealmKey(it) !== realmFilter) {
        return false;
      }
      if (tierFilter !== 'all' && it.accessTier !== tierFilter) return false;
      if (activeFilter === 'active' && !it.isActive) return false;
      if (activeFilter === 'inactive' && it.isActive) return false;
      if (!q) return true;
      const nodeKey = it.kind === 'gauntlet' ? getGauntletNodeKey(it).toLowerCase() : '';
      const realmKey = it.kind === 'gauntlet' ? getGauntletRealmKey(it).toLowerCase() : '';
      return (
        getPuzzleDisplayTitle(it).toLowerCase().includes(q) ||
        it.itemKey.toLowerCase().includes(q) ||
        getPuzzleCategoryLabel(it).toLowerCase().includes(q) ||
        it.packTag.toLowerCase().includes(q) ||
        nodeKey.includes(q) ||
        realmKey.includes(q)
      );
    });
  }, [items, kindFilter, realmFilter, tierFilter, activeFilter, query]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredItems, safePage],
  );

  const allOnPageSelected =
    pagedItems.length > 0 && pagedItems.every((it) => selectedKeys.has(it.itemKey));

  const toggleSelectAllOnPage = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        for (const it of pagedItems) next.delete(it.itemKey);
      } else {
        for (const it of pagedItems) next.add(it.itemKey);
      }
      return next;
    });
  };

  const toggleSelectOne = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Keep open edit drawer synced after remote AI translation or status changes reload the list
  useEffect(() => {
    if (!editItem) return;
    const latest = items.find((i) => i.itemKey === editItem.itemKey);
    if (!latest) return;
    const trChanged =
      JSON.stringify(latest.translations ?? {}) !== JSON.stringify(editItem.translations ?? {});
    if (latest.version !== editItem.version || trChanged) {
      setEditItem(latest);
      setEditLocaleValues(buildLocaleValuesFromItem(latest));
    }
  }, [items, editItem]);

  const openEditor = (item: TrainingPuzzleItem) => {
    setIsCreatingNew(false);
    setEditItem(item);
    setEditItemKeyInput(item.itemKey);
    setEditLocaleValues(buildLocaleValuesFromItem(item));
    setEditKind(item.kind);
    setEditDifficulty(normalizeDifficulty(item.difficulty));
    setEditCategory(item.category);
    setEditPackTag(item.packTag);
    setEditTier(item.accessTier);
    setEditSortOrder(String(item.sortOrder));
    setEditActive(item.isActive);
    setEditFen(item.fen);
    setEditMovesText(item.solutionIccs.join(' '));
    const m = item.meta || {};
    setEditGauntletRealmKey(typeof m.realmKey === 'string' && m.realmKey ? m.realmKey : item.category || 'realm_1_qi');
    setEditGauntletNodeKey(typeof m.nodeKey === 'string' && m.nodeKey ? m.nodeKey : item.itemKey);
    setEditGauntletNodeOrder(String(typeof m.nodeOrder === 'number' ? m.nodeOrder : item.sortOrder || 1));
    setEditGauntletSlotType(typeof m.slotType === 'string' && m.slotType ? m.slotType : 'tactic');
    setEditGauntletPieceChar(typeof m.pieceChar === 'string' && m.pieceChar ? m.pieceChar : '車');
    setEditGauntletVerifyMode(m.verifyMode === 'tactic' ? 'tactic' : 'mate');
    setEditGauntletSparringRounds(String(typeof m.sparringRounds === 'number' ? m.sparringRounds : 0));
    const accMap = m.acceptedMovesByPly as Record<string, unknown> | undefined;
    const acc0 = Array.isArray(accMap?.['0']) ? accMap?.['0'] : [];
    const firstExtra = acc0.find((x): x is string => typeof x === 'string' && x.trim().length > 0) || '';
    setEditAcceptedFirstMove(firstExtra);
  };

  const makeUniqueItemKey = (base: string): string => {
    const existing = new Set(items.map((it) => it.itemKey));
    if (!existing.has(base)) return base;
    let idx = 2;
    while (existing.has(`${base}-p${idx}`)) idx += 1;
    return `${base}-p${idx}`;
  };

  const openCreateGauntlet = () => {
    const targetRealmKey =
      kindFilter === 'gauntlet' && realmFilter !== 'all' ? realmFilter : 'realm_1_qi';
    const realmOpt =
      GAUNTLET_REALM_OPTIONS.find((r) => r.key === targetRealmKey) || GAUNTLET_REALM_OPTIONS[0];
    const realmNodes = gauntletStats.nodesByRealm.get(realmOpt.key) || [];
    const usedOrders = new Set(realmNodes.map((n) => n.nodeOrder));
    let nextNodeOrder = 1;
    while (usedOrders.has(nextNodeOrder)) nextNodeOrder += 1;
    const draftKey = makeUniqueItemKey(`g${realmOpt.order}-${nextNodeOrder}`);
    const draftSortOrder = (realmOpt.order - 1) * 100 + nextNodeOrder * 10;
    const draftItem: TrainingPuzzleItem = {
      itemKey: draftKey,
      kind: 'gauntlet',
      title: '',
      category: realmOpt.key,
      categoryLabel: '1步破阵',
      difficulty: realmOpt.order <= 2 ? 'basic' : realmOpt.order === 3 ? 'intermediate' : realmOpt.order === 4 ? 'hard' : 'master',
      fen: '4ka3/4c4/9/9/9/9/9/1R7/9/3K5 w - - 0 1',
      solutionIccs: ['b2b9'],
      meta: {
        realmKey: realmOpt.key,
        realmOrder: realmOpt.order,
        realmMinElo: realmOpt.minElo,
        nodeKey: `realm_${realmOpt.order}_node_${nextNodeOrder}`,
        nodeOrder: nextNodeOrder,
        slotType: nextNodeOrder === 5 ? 'boss' : 'tactic',
        pieceChar: '車',
        verifyMode: 'mate',
        sparringRounds: 0,
      },
      accessTier: 'free',
      packTag: '',
      sortOrder: draftSortOrder,
      isActive: true,
      version: 0,
    };
    openEditor(draftItem);
    setIsCreatingNew(true);
  };

  const openAppendToGauntletNodePool = (source: TrainingPuzzleItem) => {
    const realmKey = getGauntletRealmKey(source);
    const nodeKey = getGauntletNodeKey(source);
    const nodeOrder = getGauntletNodeOrder(source);
    const pool = gauntletStats.poolByNodeKey.get(nodeKey) || [source];
    const maxSort = pool.reduce((acc, it) => Math.max(acc, it.sortOrder || 0), source.sortOrder || 0);
    const baseKey = source.itemKey.replace(/-p\d+$/, '');
    const nextItemKey = makeUniqueItemKey(baseKey);
    const m = source.meta || {};
    const draftItem: TrainingPuzzleItem = {
      itemKey: nextItemKey,
      kind: 'gauntlet',
      title: '',
      category: realmKey,
      categoryLabel: source.categoryLabel || '',
      difficulty: source.difficulty,
      fen: source.fen,
      solutionIccs: [...source.solutionIccs],
      meta: {
        realmKey,
        nodeKey,
        nodeOrder,
        slotType: typeof m.slotType === 'string' && m.slotType ? m.slotType : 'tactic',
        pieceChar: typeof m.pieceChar === 'string' && m.pieceChar ? m.pieceChar : '車',
        verifyMode: m.verifyMode === 'tactic' ? 'tactic' : 'mate',
        sparringRounds: typeof m.sparringRounds === 'number' ? m.sparringRounds : 0,
      },
      accessTier: source.accessTier,
      packTag: source.packTag,
      sortOrder: maxSort + 1,
      isActive: true,
      version: 0,
    };
    openEditor(draftItem);
    setIsCreatingNew(true);
  };

  const runSinglePuzzleAudit = async () => {
    if (wasmStatus.phase !== 'ready' || !editItem) return;
    const fen = editFen.trim();
    const moves = editMovesText
      .split(/[\s,，]+/)
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);
    if (!fen || moves.length === 0) {
      setSingleAuditReport(null);
      return;
    }
    const seq = ++singleAuditSeqRef.current;
    setSingleAuditRunning(true);
    const meta: Record<string, unknown> = { ...(editItem.meta || {}) };
    if (editKind === 'gauntlet') {
      meta.verifyMode = editGauntletVerifyMode;
    }
    const report = await wasmAuditClient.auditPuzzle(
      {
        itemKey: (isCreatingNew ? editItemKeyInput : editItem.itemKey).trim() || 'draft',
        title: (editLocaleValues['zh-CN']?.title || editItem.title || '未命名题目').trim(),
        kind: editKind,
        fen,
        solutionIccs: moves,
        meta,
      },
      SINGLE_AUDIT_BUDGET,
    );
    if (seq === singleAuditSeqRef.current) {
      setSingleAuditReport(report);
      setSingleAuditRunning(false);
    }
  };

  useEffect(() => {
    if (!editItem || wasmStatus.phase !== 'ready') {
      setSingleAuditReport(null);
      setSingleAuditRunning(false);
      return;
    }
    const fen = editFen.trim();
    const moves = editMovesText
      .split(/[\s,，]+/)
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);
    if (!fen || moves.length === 0) {
      setSingleAuditReport(null);
      setSingleAuditRunning(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void runSinglePuzzleAudit();
    }, 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editItem?.itemKey, editFen, editMovesText, editKind, editGauntletVerifyMode, wasmStatus.phase, wasmStatus.nnueLoaded]);

  const handleApplyEngineFirstMove = (bestMove: string) => {
    const moves = editMovesText
      .split(/[\s,，]+/)
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);
    if (moves.length === 0) {
      setEditMovesText(bestMove);
    } else {
      moves[0] = bestMove;
      setEditMovesText(moves.join(' '));
    }
    onNotify(`已将首着替换为引擎推荐着法 ${bestMove}，请核对后续变化`, 'info');
  };

  const executeSaveEdit = async () => {
    if (!editItem) return;
    const moves = editMovesText
      .split(/[\s,，]+/)
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);
    const zhTitle = (editLocaleValues['zh-CN']?.title || '').trim();
    if (!zhTitle || !editFen.trim() || moves.length === 0) {
      onNotify('简体中文标题、FEN 局面与正解着法均不能为空', 'warning');
      return;
    }
    setSavingEdit(true);
    try {
      const effectiveItemKey = (isCreatingNew ? editItemKeyInput : editItem.itemKey).trim();
      if (!effectiveItemKey) {
        onNotify('题目主键 itemKey 不能为空', 'warning');
        setSavingEdit(false);
        return;
      }
      const baseMeta: Record<string, unknown> = {};
      if (editItem.meta) {
        for (const [k, v] of Object.entries(editItem.meta)) {
          if (!LOCALIZED_META_KEYS.has(k)) baseMeta[k] = v;
        }
      }
      if (editKind === 'gauntlet') {
        const realmOpt = GAUNTLET_REALM_OPTIONS.find((r) => r.key === editGauntletRealmKey);
        baseMeta.realmKey = editGauntletRealmKey;
        if (realmOpt) {
          baseMeta.realmOrder = realmOpt.order;
          baseMeta.realmMinElo = realmOpt.minElo;
        }
        baseMeta.nodeKey = editGauntletNodeKey.trim() || effectiveItemKey;
        baseMeta.nodeOrder = Math.max(1, Number.parseInt(editGauntletNodeOrder, 10) || 1);
        baseMeta.slotType = editGauntletSlotType;
        baseMeta.pieceChar = editGauntletPieceChar.trim() || '車';
        baseMeta.verifyMode = editGauntletVerifyMode;
        baseMeta.sparringRounds = Math.max(0, Number.parseInt(editGauntletSparringRounds, 10) || 0);
      }
      const translations: Record<string, TrainingPuzzleTranslationDto> = {};
      for (const loc of ALL_LOCALES) {
        const vals = editLocaleValues[loc] || {};
        const title = (vals.title || '').trim();
        if (!title) continue;
        const prevTr = editItem.translations?.[loc];
        const nextTrMeta: Record<string, unknown> = { ...(prevTr?.meta || {}) };
        if (loc === 'zh-CN' && editItem.meta) {
          for (const [k, v] of Object.entries(editItem.meta)) {
            if (LOCALIZED_META_KEYS.has(k) && !(k in nextTrMeta)) nextTrMeta[k] = v;
          }
        }
        if (editKind === 'gauntlet') {
          const badgeLabel = (vals.badgeLabel || '').trim();
          const hook = (vals.hook || '').trim();
          const hintDirection = (vals.hintDirection || '').trim();
          const takeaway = (vals.takeaway || '').trim();
          if (badgeLabel) {
            nextTrMeta.badgeLabel = badgeLabel;
            nextTrMeta.categoryLabel = badgeLabel;
          } else {
            delete nextTrMeta.badgeLabel;
          }
          if (hook) nextTrMeta.hook = hook;
          else delete nextTrMeta.hook;
          if (hintDirection) nextTrMeta.hintDirection = hintDirection;
          else delete nextTrMeta.hintDirection;
          if (takeaway) nextTrMeta.takeaway = takeaway;
          else delete nextTrMeta.takeaway;
        } else {
          const catLabel = (vals.categoryLabel || '').trim();
          const hint = (vals.drillHint || '').trim();
          if (catLabel) nextTrMeta.categoryLabel = catLabel;
          else delete nextTrMeta.categoryLabel;
          if (hint) nextTrMeta.drillHint = hint;
          else delete nextTrMeta.drillHint;
        }
        translations[loc] = {
          title,
          meta: nextTrMeta,
        };
      }
      const effectiveCategory =
        editKind === 'gauntlet' ? editGauntletRealmKey : editCategory.trim() || editItem.category;
      const effectiveCategoryLabel =
        editKind === 'gauntlet'
          ? (editLocaleValues['zh-CN']?.badgeLabel || '').trim()
          : (editLocaleValues['zh-CN']?.categoryLabel || '').trim();
      const extraFirst = editAcceptedFirstMove.trim().toLowerCase();
      if (extraFirst && /^[a-i][0-9][a-i][0-9]$/.test(extraFirst)) {
        baseMeta.acceptedMovesByPly = { '0': [extraFirst] };
      } else if (!extraFirst) {
        delete baseMeta.acceptedMovesByPly;
      }
      await api.upsertTrainingPuzzle({
        itemKey: effectiveItemKey,
        kind: editKind,
        title: zhTitle,
        category: effectiveCategory,
        categoryLabel: effectiveCategoryLabel,
        difficulty: editDifficulty,
        fen: editFen.trim(),
        solutionIccs: moves,
        meta: baseMeta,
        translations,
        accessTier: editTier,
        packTag: editPackTag.trim(),
        minClientVersion: editItem.minClientVersion ?? null,
        sortOrder: Number.parseInt(editSortOrder, 10) || 0,
        isActive: editActive,
      });
      onNotify(`已保存题目「${zhTitle}」`, 'success');
      setEditItem(null);
      setPendingHighRiskSave(false);
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存题目失败', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    const moves = editMovesText
      .split(/[\s,，]+/)
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);
    const zhTitle = (editLocaleValues['zh-CN']?.title || '').trim();
    if (!zhTitle || !editFen.trim() || moves.length === 0) {
      onNotify('简体中文标题、FEN 局面与正解着法均不能为空', 'warning');
      return;
    }
    if (singleAuditReport?.severity === 'high') {
      setPendingHighRiskSave(true);
      return;
    }
    await executeSaveEdit();
  };

  const pendingTranslationIds = useMemo(() => {
    const ids: string[] = [];
    for (const it of items) {
      const needs = TARGET_LOCALES.some((loc) => {
        const tr = it.translations?.[loc];
        return !tr?.title?.trim() || Boolean(tr?.isStale);
      });
      if (needs) ids.push(it.itemKey);
    }
    return ids;
  }, [items]);
  const pendingTranslationItems = pendingTranslationIds.length;

  const openBatchTranslateModal = (initialScope?: 'selected' | '20') => {
    setTranslateInitialScope(initialScope);
    setTranslateModalOpen(true);
  };

  const handleBatchUpdate = async (patch: { accessTier?: 'free' | 'pro'; isActive?: boolean }, label: string) => {
    const targets = items.filter((it) => selectedKeys.has(it.itemKey));
    if (targets.length === 0) return;
    if (targets.length > 200) {
      onNotify('单次批量修改最多支持 200 题，请分批勾选', 'warning');
      return;
    }
    setBatchBusy(true);
    try {
      const payload = targets.map((it) => ({
        ...itemToUpsertInput(it),
        ...(patch.accessTier !== undefined ? { accessTier: patch.accessTier } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      }));
      const res = await api.importTrainingPuzzles(payload);
      onNotify(`已批量${label} ${res.imported} 题（v${res.latestVersion}）`, 'success');
      setSelectedKeys(new Set());
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `批量${label}失败`, 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleExportJson = () => {
    if (filteredItems.length === 0) {
      onNotify('当前筛选结果为空，无可导出题目', 'warning');
      return;
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      count: filteredItems.length,
      items: filteredItems.map(itemToUpsertInput),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `training-puzzles-${kindFilter}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`已导出 ${filteredItems.length} 题为 JSON 文件`, 'success');
  };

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
      setBatchAuditReports([]);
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

  const runBatchAuditForList = async (
    list: UpsertTrainingPuzzleInput[],
  ): Promise<PuzzleAuditReport[] | null> => {
    batchAuditAbortRef.current = false;
    setBatchAuditing(true);
    setBatchAuditDone(0);
    setBatchAuditTotal(list.length);
    setBatchAuditReports([]);
    const collected: PuzzleAuditReport[] = [];
    try {
      for (let i = 0; i < list.length; i += 1) {
        if (batchAuditAbortRef.current) return null;
        const item = list[i];
        const report = await wasmAuditClient.auditPuzzle(
          {
            itemKey: item.itemKey,
            title: item.title || item.translations?.['zh-CN']?.title || item.itemKey,
            kind: item.kind,
            fen: item.fen,
            solutionIccs: item.solutionIccs,
            meta: item.meta,
          },
          BATCH_AUDIT_BUDGET,
        );
        if (batchAuditAbortRef.current) return null;
        collected.push(report);
        setBatchAuditDone(i + 1);
        setBatchAuditReports([...collected]);
      }
      return collected;
    } finally {
      setBatchAuditing(false);
    }
  };

  const handleRunBatchAudit = async () => {
    if (wasmStatus.phase !== 'ready') {
      onNotify('请先在上方引擎栏载入 .wasm 引擎文件后再执行深度质检', 'warning');
      return;
    }
    const list = parseInputOrNotify();
    if (!list) return;
    const reports = await runBatchAuditForList(list);
    if (!reports) {
      onNotify('已停止引擎深度质检', 'info');
      return;
    }
    const highCount = reports.filter((r) => r.severity === 'high').length;
    const warnCount = reports.filter((r) => r.severity === 'warn').length;
    if (highCount === 0 && warnCount === 0) {
      onNotify(`引擎深度质检通过：全部 ${reports.length} 题未发现明显异常`, 'success');
    } else {
      onNotify(
        `引擎深度质检完成：发现高危 ${highCount} 题、预警 ${warnCount} 题（共 ${reports.length} 题）`,
        highCount > 0 ? 'warning' : 'info',
      );
    }
  };

  const handleAbortBatchAudit = () => {
    batchAuditAbortRef.current = true;
    void wasmAuditClient.abortActiveSearch();
  };

  const handleExcludeImportKeys = (keysToExclude: Set<string>, reasonLabel: string) => {
    if (keysToExclude.size === 0) return;
    const list = parseInputOrNotify();
    if (!list) return;
    const remaining = list.filter((it) => !keysToExclude.has(it.itemKey));
    const removedCount = list.length - remaining.length;
    if (removedCount === 0) return;
    setJsonText(remaining.length > 0 ? JSON.stringify({ items: remaining }, null, 2) : '');
    setPreviewResult(null);
    setBatchAuditReports((prev) => prev.filter((r) => !keysToExclude.has(r.itemKey)));
    setPendingHighRiskImport(null);
    onNotify(
      remaining.length > 0
        ? `已剔除 ${removedCount} 道${reasonLabel}，剩余 ${remaining.length} 题待导入`
        : `已剔除全部 ${removedCount} 道${reasonLabel}，当前待导入列表为空`,
      'info',
    );
  };

  const handleApplyImportEngineFirstMove = async (itemKey: string, bestMove: string) => {
    const list = parseInputOrNotify();
    if (!list) return;
    let targetItem: UpsertTrainingPuzzleInput | null = null;
    const updated = list.map((it) => {
      if (it.itemKey !== itemKey) return it;
      const nextMoves = [bestMove, ...(it.solutionIccs || []).slice(1)];
      const nextItem = { ...it, solutionIccs: nextMoves };
      targetItem = nextItem;
      return nextItem;
    });
    if (!targetItem) return;
    setJsonText(JSON.stringify({ items: updated }, null, 2));
    setPreviewResult(null);
    setPendingHighRiskImport(null);
    onNotify(`已将「${itemKey}」首着修改为 ${bestMove}`, 'success');
    if (wasmStatus.phase === 'ready') {
      const recheck = targetItem as UpsertTrainingPuzzleInput;
      try {
        const nextReport = await wasmAuditClient.auditPuzzle(
          {
            itemKey: recheck.itemKey,
            title: recheck.title || recheck.translations?.['zh-CN']?.title || recheck.itemKey,
            kind: recheck.kind,
            fen: recheck.fen,
            solutionIccs: recheck.solutionIccs,
            meta: recheck.meta,
          },
          BATCH_AUDIT_BUDGET,
        );
        setBatchAuditReports((prev) =>
          prev.map((r) => (r.itemKey === itemKey ? nextReport : r)),
        );
      } catch {
        // Keep existing report if re-audit fails
      }
    }
  };

  const handleApplyAllImportEngineFirstMoves = async () => {
    const list = parseInputOrNotify();
    if (!list) return;
    const fixMap = new Map<string, string>();
    for (const r of batchAuditReports) {
      if (r.severity !== 'pass' && r.engineBestMove && r.engineBestMove !== r.expectedFirstMove) {
        fixMap.set(r.itemKey, r.engineBestMove);
      }
    }
    if (fixMap.size === 0) return;
    const updated = list.map((it) => {
      const bm = fixMap.get(it.itemKey);
      if (!bm) return it;
      return { ...it, solutionIccs: [bm, ...(it.solutionIccs || []).slice(1)] };
    });
    setJsonText(JSON.stringify({ items: updated }, null, 2));
    setPreviewResult(null);
    setPendingHighRiskImport(null);
    onNotify(`已批量采纳 ${fixMap.size} 题的引擎推荐首着，正在重新深度质检…`, 'info');
    if (wasmStatus.phase === 'ready') {
      await runBatchAuditForList(updated);
    } else {
      setBatchAuditReports([]);
    }
  };

  const handleImportOnlyPassed = async () => {
    const list = parseInputOrNotify();
    if (!list) return;
    const passKeys = new Set(
      batchAuditReports.filter((r) => r.severity === 'pass').map((r) => r.itemKey),
    );
    const passedList = list.filter((it) => passKeys.has(it.itemKey));
    if (passedList.length === 0) {
      onNotify('当前没有质检通过的题目可导入', 'warning');
      return;
    }
    await executeConfirmImport(passedList);
  };

  const handleRunHistoryAudit = async (targets: TrainingPuzzleItem[]) => {
    if (wasmStatus.phase !== 'ready') {
      onNotify('深度质检引擎尚未就绪，请稍候或在批量导入面板「高级」中检查引擎状态', 'warning');
      return;
    }
    if (targets.length === 0) {
      onNotify('当前没有可质检的历史题目', 'warning');
      return;
    }
    historyAuditAbortRef.current = false;
    setHistoryAuditing(true);
    setHistoryAuditDone(0);
    setHistoryAuditTotal(targets.length);
    setHistoryAuditReports([]);
    const collected: PuzzleAuditReport[] = [];
    try {
      for (let i = 0; i < targets.length; i += 1) {
        if (historyAuditAbortRef.current) {
          onNotify(`已停止历史题库质检（已完成 ${collected.length}/${targets.length} 题）`, 'info');
          return;
        }
        const it = targets[i];
        const report = await wasmAuditClient.auditPuzzle(
          {
            itemKey: it.itemKey,
            title: getPuzzleDisplayTitle(it),
            kind: it.kind,
            fen: it.fen,
            solutionIccs: it.solutionIccs,
            meta: it.meta,
          },
          BATCH_AUDIT_BUDGET,
        );
        if (historyAuditAbortRef.current) {
          onNotify(`已停止历史题库质检（已完成 ${collected.length}/${targets.length} 题）`, 'info');
          return;
        }
        collected.push(report);
        setHistoryAuditDone(i + 1);
        setHistoryAuditReports([...collected]);
      }
      const highCount = collected.filter((r) => r.severity === 'high').length;
      const warnCount = collected.filter((r) => r.severity === 'warn').length;
      if (highCount === 0 && warnCount === 0) {
        onNotify(`历史题库深度质检通过：全部 ${collected.length} 题未发现明显异常`, 'success');
      } else {
        onNotify(
          `历史题库深度质检完成：高危 ${highCount} 题、预警 ${warnCount} 题（共 ${collected.length} 题），可直接勾选、编辑或批量删除`,
          highCount > 0 ? 'warning' : 'info',
        );
      }
    } finally {
      setHistoryAuditing(false);
    }
  };

  const handleAbortHistoryAudit = () => {
    historyAuditAbortRef.current = true;
    void wasmAuditClient.abortActiveSearch();
  };

  const openBatchDeleteSelected = () => {
    const targets = items.filter((it) => selectedKeys.has(it.itemKey));
    if (targets.length === 0) return;
    setBatchDeleteTargets(targets);
  };

  const handleConfirmBatchDelete = async () => {
    if (!batchDeleteTargets || batchDeleteTargets.length === 0) return;
    setBatchDeleting(true);
    const deletedKeys = new Set<string>();
    let failedCount = 0;
    try {
      const queue = [...batchDeleteTargets];
      const concurrency = 5;
      const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (!item) break;
          try {
            await api.deleteTrainingPuzzle(item.itemKey, true);
            deletedKeys.add(item.itemKey);
          } catch {
            failedCount += 1;
          }
        }
      });
      await Promise.all(workers);

      if (deletedKeys.size > 0) {
        setSelectedKeys((prev) => {
          const next = new Set(prev);
          for (const k of deletedKeys) next.delete(k);
          return next;
        });
        setHistoryAuditReports((prev) => prev.filter((r) => !deletedKeys.has(r.itemKey)));
        await onReload();
        onDataMutated();
      }
      if (failedCount === 0) {
        onNotify(`已批量物理删除 ${deletedKeys.size} 道题目`, 'success');
      } else {
        onNotify(
          `批量删除完成：成功 ${deletedKeys.size} 题，失败 ${failedCount} 题`,
          deletedKeys.size > 0 ? 'warning' : 'error',
        );
      }
      setBatchDeleteTargets(null);
    } finally {
      setBatchDeleting(false);
    }
  };

  const executeConfirmImport = async (list: UpsertTrainingPuzzleInput[]) => {
    setImporting(true);
    try {
      const res = await api.importTrainingPuzzles(list);
      onNotify(`批量导入成功：共入库/更新 ${res.imported} 题（最新版本号 v${res.latestVersion}）`, 'success');
      setJsonText('');
      setPreviewResult(null);
      setBatchAuditReports([]);
      setPendingHighRiskImport(null);
      setShowImporter(false);
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批量导入专项训练题库失败', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmImport = async () => {
    const list = parseInputOrNotify();
    if (!list) return;
    const shouldAutoAudit =
      wasmStatus.phase === 'ready' &&
      autoAuditSmallBatch &&
      list.length <= SMALL_BATCH_AUTO_AUDIT_LIMIT;

    if (shouldAutoAudit) {
      const alreadyAuditedKeys = new Set(batchAuditReports.map((r) => r.itemKey));
      const sameBatchAudited =
        batchAuditReports.length === list.length &&
        list.every((it) => alreadyAuditedKeys.has(it.itemKey));
      const reports = sameBatchAudited ? batchAuditReports : await runBatchAuditForList(list);
      if (!reports) {
        onNotify('已取消导入前的深度质检', 'info');
        return;
      }
      const highCount = reports.filter((r) => r.severity === 'high').length;
      if (highCount > 0) {
        setPendingHighRiskImport({ list, highCount });
        return;
      }
    }
    await executeConfirmImport(list);
  };

  const handleToggleActive = async (item: TrainingPuzzleItem) => {
    setBusyKey(item.itemKey);
    try {
      await api.upsertTrainingPuzzle({
        ...itemToUpsertInput(item),
        isActive: !item.isActive,
      });
      onNotify(item.isActive ? `已停用下架「${item.title}」` : `已重新上架「${item.title}」`, 'success');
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
        ...itemToUpsertInput(item),
        accessTier: nextTier,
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

  const handleConfirmHardDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteTrainingPuzzle(deleteTarget.itemKey, true);
      onNotify(`已物理删除「${deleteTarget.title}」`, 'success');
      setDeleteTarget(null);
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.itemKey);
        return next;
      });
      setHistoryAuditReports((prev) => prev.filter((r) => r.itemKey !== deleteTarget.itemKey));
      await onReload();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '删除题目失败', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const previewEditMoves = useMemo(
    () =>
      editMovesText
        .split(/[\s,，]+/)
        .map((m) => m.trim().toLowerCase())
        .filter(Boolean),
    [editMovesText],
  );

  const importHighReports = batchAuditReports.filter((r) => r.severity === 'high');
  const importWarnReports = batchAuditReports.filter((r) => r.severity === 'warn');
  const importPassCount = batchAuditReports.filter((r) => r.severity === 'pass').length;
  const importFixableCount = batchAuditReports.filter(
    (r) => r.severity !== 'pass' && r.engineBestMove && r.engineBestMove !== r.expectedFirstMove,
  ).length;

  const importAuditBulkActions: BatchAuditBulkAction[] = [];
  if (!batchAuditing && batchAuditReports.length > 0) {
    if (importHighReports.length > 0) {
      importAuditBulkActions.push({
        key: 'exclude-high',
        label: `一键剔除高危题 (${importHighReports.length})`,
        tone: 'danger',
        onClick: () =>
          handleExcludeImportKeys(
            new Set(importHighReports.map((r) => r.itemKey)),
            '高危题目',
          ),
      });
    }
    if (importHighReports.length + importWarnReports.length > 0 && importPassCount > 0) {
      importAuditBulkActions.push({
        key: 'keep-pass-only',
        label: `仅保留通过题 (${importPassCount})`,
        tone: 'primary',
        onClick: () =>
          handleExcludeImportKeys(
            new Set(
              batchAuditReports.filter((r) => r.severity !== 'pass').map((r) => r.itemKey),
            ),
            '异常题目',
          ),
      });
    }
    if (importFixableCount > 0) {
      importAuditBulkActions.push({
        key: 'apply-all-first-moves',
        label: `批量采纳引擎首着 (${importFixableCount})`,
        tone: 'neutral',
        onClick: () => void handleApplyAllImportEngineFirstMoves(),
      });
    }
  }

  const historyHighReports = historyAuditReports.filter((r) => r.severity === 'high');
  const historyFlaggedReports = historyAuditReports.filter((r) => r.severity !== 'pass');
  const historyAuditBulkActions: BatchAuditBulkAction[] = [];
  if (!historyAuditing && historyAuditReports.length > 0) {
    if (historyHighReports.length > 0) {
      historyAuditBulkActions.push({
        key: 'delete-history-high',
        label: `批量删除高危题 (${historyHighReports.length})`,
        tone: 'danger',
        disabled: batchDeleting,
        onClick: () => {
          const highKeySet = new Set(historyHighReports.map((r) => r.itemKey));
          const targets = items.filter((it) => highKeySet.has(it.itemKey));
          if (targets.length > 0) setBatchDeleteTargets(targets);
        },
      });
      historyAuditBulkActions.push({
        key: 'select-history-high',
        label: `勾选全部高危 (${historyHighReports.length})`,
        tone: 'neutral',
        onClick: () => {
          setSelectedKeys(new Set(historyHighReports.map((r) => r.itemKey)));
          onNotify(`已勾选 ${historyHighReports.length} 道高危题目`, 'info');
        },
      });
    }
    if (historyFlaggedReports.length > 0) {
      historyAuditBulkActions.push({
        key: 'select-history-flagged',
        label: `勾选全部异常 (${historyFlaggedReports.length})`,
        tone: 'neutral',
        onClick: () => {
          setSelectedKeys(new Set(historyFlaggedReports.map((r) => r.itemKey)));
          onNotify(`已勾选 ${historyFlaggedReports.length} 道异常题目`, 'info');
        },
      });
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-3.5">
        {diversityReport && (
          <div className="rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] p-3 space-y-2 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--xq-text-primary)]">
                破阵图五境多样性体检（总计 {diversityReport.totalPuzzles} 题 · {diversityReport.healthy ? '健康均衡' : '存在失衡预警'}）
              </span>
              <button
                type="button"
                onClick={() => setDiversityReport(null)}
                className="text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                收起
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {diversityReport.realms.map((r) => (
                <div
                  key={r.realmKey}
                  className="rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-2 space-y-1"
                >
                  <div className="font-mono text-[11px] font-semibold text-[var(--xq-text-primary)]">{r.realmKey}</div>
                  <div className="text-[11px] text-[var(--xq-text-secondary)]">
                    开局 {r.opening} · 中局 {r.middlegame} · 残局 {r.endgame}
                  </div>
                  <div className="text-[11px] text-[var(--xq-text-muted)]">
                    1步 {r.oneMove} · 多步 {r.multiMove}（最深 {r.maxAttackerSteps} 步）
                  </div>
                  {r.warnings.length > 0 && (
                    <div className="text-[11px] text-[var(--xq-crimson)]">{r.warnings.join('；')}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        {showReportsQueue && (
          <div className="rounded-lg border border-[var(--xq-crimson)]/35 bg-[var(--xq-bg-canvas)] p-3 space-y-2 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--xq-crimson)]">
                线上错题举报与异常 Cook 队列（{puzzleReports.length} 条待处理）
              </span>
              <button
                type="button"
                onClick={() => setShowReportsQueue(false)}
                className="text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                收起
              </button>
            </div>
            {loadingReports ? (
              <div className="text-[var(--xq-text-muted)]">加载中…</div>
            ) : puzzleReports.length === 0 ? (
              <div className="text-[var(--xq-jade)]">暂无待处理举报，线上题库健康。</div>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {puzzleReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-[var(--xq-text-primary)]">{rep.itemKey}</span>
                      <span className="ml-2 text-[11px] text-[var(--xq-crimson)]">[{rep.reasonCode}]</span>
                      <span className="ml-2 text-[11px] text-[var(--xq-text-muted)]">{rep.kind} · {rep.puzzleSource}</span>
                      {rep.playedIccs && (
                        <span className="ml-2 font-mono text-[11px] text-[var(--xq-amber)]">着法:{rep.playedIccs}</span>
                      )}
                      {rep.detail && <div className="text-[11px] text-[var(--xq-text-secondary)] truncate">{rep.detail}</div>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep.id, 'deactivate')}
                        className="rounded border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-2 py-1 text-[11px] text-[var(--xq-crimson)] cursor-pointer"
                      >
                        下架熔断
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep.id, 'resolve')}
                        className="rounded border border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] px-2 py-1 text-[11px] text-[var(--xq-jade)] cursor-pointer"
                      >
                        已修复
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep.id, 'dismiss')}
                        className="rounded border border-[var(--xq-border)] px-2 py-1 text-[11px] text-[var(--xq-text-muted)] cursor-pointer"
                      >
                        忽略
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
              云端专项训练题库
            </h3>
            <p className="mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
              按栏目（杀法百科 / 残局定式 / 盲棋心算 / 反陷阱 / 每日精选 / 破阵图 / 棋力评测）统一下发至移动端；服务端入库强制校验唯一解与棋规，支持 tombstone 热下架。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={serverReauditing || items.length === 0}
              onClick={() => void handleServerReaudit()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] px-3 py-2 text-[12px] font-medium text-[var(--xq-jade)] hover:opacity-90 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{serverReauditing ? '服务端重审中…' : '服务端重审'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleDiversityReport()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] whitespace-nowrap cursor-pointer"
            >
              <span>多样性体检</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !showReportsQueue;
                setShowReportsQueue(next);
                if (next) void handleLoadReports();
              }}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-3 py-2 text-[12px] font-medium text-[var(--xq-crimson)] hover:opacity-90 whitespace-nowrap cursor-pointer"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              <span>错题举报{puzzleReports.length > 0 ? ` (${puzzleReports.length})` : ''}</span>
            </button>
            <button
              type="button"
              disabled={items.length === 0 || batchAuditing}
              onClick={() => {
                if (historyAuditing) {
                  handleAbortHistoryAudit();
                  return;
                }
                const targets =
                  selectedKeys.size > 0
                    ? items.filter((it) => selectedKeys.has(it.itemKey))
                    : filteredItems;
                void handleRunHistoryAudit(targets);
              }}
              title={
                wasmStatus.phase === 'ready'
                  ? '对当前筛选结果或已勾选的历史题目执行浏览器 WASM 深度质检'
                  : '等待深度质检引擎就绪'
              }
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Cpu className="h-3.5 w-3.5 text-[var(--xq-accent)]" />
              <span>
                {historyAuditing
                  ? `停止质检 (${historyAuditDone}/${historyAuditTotal})`
                  : selectedKeys.size > 0
                    ? `深度质检已选 (${selectedKeys.size})`
                    : `深度质检题库 (${filteredItems.length})`}
              </span>
            </button>
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => openBatchTranslateModal(selectedKeys.size > 0 ? 'selected' : '20')}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-[12px] font-medium text-violet-300 hover:bg-violet-500/25 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>
                AI 补全三语{pendingTranslationItems > 0 ? ` (${pendingTranslationItems})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出 JSON（{filteredItems.length}）</span>
            </button>
            <button
              type="button"
              onClick={openCreateGauntlet}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-amber)]/50 bg-[var(--xq-amber-soft)] px-3 py-2 text-[13px] font-medium text-[var(--xq-amber)] hover:opacity-90 whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新建破阵题</span>
            </button>
            <button
              type="button"
              onClick={() => setShowImporter((v) => !v)}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 py-2 text-[13px] font-medium text-[var(--xq-accent-fg)] hover:opacity-95 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{showImporter ? '收起批量导入' : '批量导入 JSON 题库'}</span>
            </button>
          </div>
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
              { key: 'gauntlet', label: '破阵图' },
              { key: 'assessment', label: '棋力评测' },
            ] as const
          ).map((opt) => {
            const active = kindFilter === opt.key;
            const cnt = kindCounts[opt.key] || 0;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setKindFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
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
                  { key: 'all', label: '全部状态' },
                  { key: 'active', label: `上架 ${activeCounts.active}` },
                  { key: 'inactive', label: `停用 ${activeCounts.inactive}` },
                ] as const
              ).map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setActiveFilter(s.key)}
                  className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                    activeFilter === s.key
                      ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                      : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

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
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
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
                className="min-h-[34px] w-48 sm:w-56 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-8 pr-7 text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {kindFilter === 'gauntlet' && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--xq-amber)]/25 bg-[var(--xq-bg-canvas)] px-3 py-2">
            <span className="text-[11px] font-medium text-[var(--xq-amber)] mr-1">破阵五境：</span>
            <button
              type="button"
              onClick={() => setRealmFilter('all')}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                realmFilter === 'all'
                  ? 'border-[var(--xq-amber)] bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
                  : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
              }`}
            >
              <span>全部五境</span>
              <span className="font-mono-num opacity-80">
                {gauntletStats.totalNodes}关/{gauntletStats.totalPuzzles}题
              </span>
            </button>
            {GAUNTLET_REALM_OPTIONS.map((r) => {
              const active = realmFilter === r.key;
              const nCnt = gauntletStats.realmNodesMap.get(r.key)?.size || 0;
              const pCnt = gauntletStats.realmPuzzleCounts.get(r.key) || 0;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setRealmFilter(r.key)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--xq-amber)] bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
                      : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
                  }`}
                >
                  <span>{r.shortLabel}</span>
                  <span className="font-mono-num opacity-75">
                    {nCnt}关/{pCnt}题
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Batch Action Bar */}
        {selectedKeys.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--xq-accent)]/35 bg-[var(--xq-accent-soft)]/50 px-3 py-2 text-[12px]">
            <span className="font-medium text-[var(--xq-accent)]">
              已勾选 {selectedKeys.size} 道题目
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => openBatchTranslateModal('selected')}
                className="rounded-md border border-violet-500/40 bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-violet-300 hover:bg-violet-500/15 cursor-pointer disabled:opacity-50"
              >
                AI 翻译已勾选
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void handleBatchUpdate({ accessTier: 'pro' }, '设为 Pro')}
                className="rounded-md border border-[var(--xq-amber)]/40 bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-amber)] hover:brightness-105 cursor-pointer disabled:opacity-50"
              >
                批量设为 Pro
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void handleBatchUpdate({ accessTier: 'free' }, '设为免费')}
                className="rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer disabled:opacity-50"
              >
                批量设为免费
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void handleBatchUpdate({ isActive: true }, '上架')}
                className="rounded-md border border-[var(--xq-jade)]/40 bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-jade)] hover:brightness-105 cursor-pointer disabled:opacity-50"
              >
                批量上架
              </button>
              <button
                type="button"
                disabled={batchBusy || batchDeleting}
                onClick={() => void handleBatchUpdate({ isActive: false }, '停用')}
                className="rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] cursor-pointer disabled:opacity-50"
              >
                批量停用
              </button>
              <button
                type="button"
                disabled={batchBusy || batchDeleting || historyAuditing}
                onClick={() => {
                  const targets = items.filter((it) => selectedKeys.has(it.itemKey));
                  void handleRunHistoryAudit(targets);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-accent)]/40 bg-[var(--xq-bg-surface)] px-2.5 py-1 font-medium text-[var(--xq-accent)] hover:brightness-105 cursor-pointer disabled:opacity-50"
              >
                <Cpu className="h-3 w-3" />
                <span>深度质检已选</span>
              </button>
              <button
                type="button"
                disabled={batchBusy || batchDeleting}
                onClick={openBatchDeleteSelected}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-crimson)]/45 bg-[var(--xq-crimson-soft)] px-2.5 py-1 font-medium text-[var(--xq-crimson)] hover:brightness-105 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>批量删除 ({selectedKeys.size})</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedKeys(new Set())}
                className="px-2 py-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                取消勾选
              </button>
            </div>
          </div>
        )}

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
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>选择 JSON 文件</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (batchAuditing) handleAbortBatchAudit();
                    setShowImporter(false);
                    setPreviewResult(null);
                    setBatchAuditReports([]);
                  }}
                  className="rounded-md p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                  aria-label="关闭导入面板"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <WasmAuditBar onNotify={onNotify} />

            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setPreviewResult(null);
                setBatchAuditReports([]);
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

            <BatchAuditSummaryBox
              title="导入前深度质检"
              running={batchAuditing}
              doneCount={batchAuditDone}
              totalCount={batchAuditTotal}
              reports={batchAuditReports}
              onAbort={handleAbortBatchAudit}
              bulkActions={importAuditBulkActions}
              onExcludeItem={(key) => handleExcludeImportKeys(new Set([key]), '问题题目')}
              onApplyEngineFirstMove={(key, move) => void handleApplyImportEngineFirstMove(key, move)}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                {wasmStatus.phase === 'ready' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--xq-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoAuditSmallBatch}
                      onChange={(e) => setAutoAuditSmallBatch(e.target.checked)}
                      className="accent-[var(--xq-accent-bg)]"
                    />
                    <span>小批量（≤{SMALL_BATCH_AUTO_AUDIT_LIMIT} 题）导入前自动深度质检</span>
                  </label>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={previewing || importing || batchAuditing}
                  onClick={handlePreviewImport}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{previewing ? '预检中…' : '服务端棋规预检（不入库）'}</span>
                </button>
                <button
                  type="button"
                  disabled={batchAuditing || importing || previewing}
                  onClick={() => void handleRunBatchAudit()}
                  title={
                    wasmStatus.phase === 'ready'
                      ? '在浏览器 Web Worker 中逐题执行 MultiPV=2 深度质检（检查漏算、错着与多解）'
                      : '请先在上方载入 .wasm 引擎文件'
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-50 cursor-pointer"
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>{batchAuditing ? `深度质检中 (${batchAuditDone}/${batchAuditTotal})…` : '引擎深度质检（MultiPV）'}</span>
                </button>
                {!batchAuditing &&
                  batchAuditReports.length > 0 &&
                  importHighReports.length + importWarnReports.length > 0 &&
                  importPassCount > 0 && (
                    <button
                      type="button"
                      disabled={importing || previewing || batchAuditing}
                      onClick={() => void handleImportOnlyPassed()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-jade)]/50 bg-[var(--xq-jade-soft)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-jade)] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>仅导入通过题 ({importPassCount})</span>
                    </button>
                  )}
                <button
                  type="button"
                  disabled={importing || previewing || batchAuditing}
                  onClick={handleConfirmImport}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--xq-accent-fg)] hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{importing ? '导入中…' : '确认批量导入'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {(historyAuditing || historyAuditReports.length > 0) && (
        <BatchAuditSummaryBox
          title="历史题库深度质检"
          running={historyAuditing}
          doneCount={historyAuditDone}
          totalCount={historyAuditTotal}
          reports={historyAuditReports}
          onAbort={handleAbortHistoryAudit}
          onDismiss={() => setHistoryAuditReports([])}
          bulkActions={historyAuditBulkActions}
          onEditItem={(itemKey) => {
            const target = items.find((it) => it.itemKey === itemKey);
            if (target) openEditor(target);
          }}
          onDeleteItem={(itemKey) => {
            const target = items.find((it) => it.itemKey === itemKey);
            if (target) setDeleteTarget(target);
          }}
        />
      )}

      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
            正在加载云端专项训练题库…
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Sparkles className="mx-auto h-6 w-6 text-[var(--xq-text-muted)] opacity-70" />
            <p className="text-[13px] text-[var(--xq-text-secondary)]">
              {items.length === 0
                ? '云端专项训练题库暂无题目，请点击上方「批量导入 JSON 题库」导入。'
                : '当前筛选条件下没有匹配的题目。'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[11px] font-medium text-[var(--xq-text-muted)]">
                    <th className="pl-4 pr-2 py-2.5 w-9">
                      <input
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAllOnPage}
                        aria-label="全选本页题目"
                        className="accent-[var(--xq-accent-bg)] cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-2.5">题目 / Key</th>
                    <th className="px-3 py-2.5">栏目与分类</th>
                    <th className="px-3 py-2.5">权限</th>
                    <th className="px-3 py-2.5">正解 / 排序</th>
                    <th className="px-3 py-2.5">专题包</th>
                    <th className="px-3 py-2.5">状态</th>
                    <th className="px-4 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)] text-[13px]">
                  {pagedItems.map((item) => {
                    const km = KIND_META[item.kind] || KIND_META.tactic;
                    const isBusy = busyKey === item.itemKey;
                    const checked = selectedKeys.has(item.itemKey);
                    const isGauntlet = item.kind === 'gauntlet';
                    const gRealmKey = isGauntlet ? getGauntletRealmKey(item) : '';
                    const gRealmOpt = isGauntlet
                      ? GAUNTLET_REALM_OPTIONS.find((r) => r.key === gRealmKey)
                      : undefined;
                    const gNodeKey = isGauntlet ? getGauntletNodeKey(item) : '';
                    const gNodeOrder = isGauntlet ? getGauntletNodeOrder(item) : 0;
                    const gPool = isGauntlet ? gauntletStats.poolByNodeKey.get(gNodeKey) || [item] : [];
                    const gPoolIdx = isGauntlet ? gPool.findIndex((p) => p.itemKey === item.itemKey) : -1;
                    const gVerifyMode = item.meta?.verifyMode === 'tactic' ? 'tactic' : 'mate';
                    return (
                      <tr
                        key={item.itemKey}
                        className={
                          checked
                            ? 'bg-[var(--xq-accent-soft)]/30'
                            : 'hover:bg-[var(--xq-bg-canvas)]/60'
                        }
                      >
                        <td className="pl-4 pr-2 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectOne(item.itemKey)}
                            aria-label={`勾选 ${item.title}`}
                            className="accent-[var(--xq-accent-bg)] cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-[var(--xq-text-primary)]">{getPuzzleDisplayTitle(item)}</span>
                            {item.auditStatus && item.auditStatus !== 'pending' && (
                              <span
                                title={
                                  item.auditProof
                                    ? `阶段:${item.auditProof.phaseTag} · 求解器:${item.auditProof.solverVerified ? '已证明' : '未证明'} · 唯一性:${item.auditProof.uniquenessVerified ? '唯一' : '冲突'}${item.auditProof.issues?.length ? ` · ${item.auditProof.issues.map((i) => i.title).join('；')}` : ''}`
                                    : item.quarantineReason || item.auditStatus
                                }
                                className={`inline-flex items-center rounded px-1.5 py-0 text-[10px] font-semibold leading-4 ${
                                  item.auditStatus === 'pass'
                                    ? 'bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                                    : item.auditStatus === 'warn'
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      : 'bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                                }`}
                              >
                                {item.auditStatus === 'pass'
                                  ? `深审通过${item.auditProof?.phaseTag ? `·${item.auditProof.phaseTag === 'middlegame' ? '中局' : item.auditProof.phaseTag === 'opening' ? '开局' : '残局'}` : ''}`
                                  : item.auditStatus === 'warn'
                                    ? '待复核'
                                    : '未通过'}
                              </span>
                            )}
                            {(() => {
                              const auditRep = historyAuditByKey.get(item.itemKey);
                              if (!auditRep) return null;
                              const tip =
                                auditRep.issues.length > 0
                                  ? auditRep.issues.map((x) => `${x.title}：${x.detail}`).join('；')
                                  : `引擎首推 ${auditRep.engineBestMove || '—'}，未发现异常`;
                              return (
                                <span
                                  title={tip}
                                  className={`inline-flex items-center rounded px-1.5 py-0 text-[10px] font-semibold leading-4 ${
                                    auditRep.severity === 'high'
                                      ? 'bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                                      : auditRep.severity === 'warn'
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                        : 'bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                                  }`}
                                >
                                  {auditRep.severity === 'high'
                                    ? '质检高危'
                                    : auditRep.severity === 'warn'
                                      ? '质检预警'
                                      : '质检通过'}
                                </span>
                              );
                            })()}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] text-[var(--xq-text-muted)]">{item.itemKey}</span>
                            {TARGET_LOCALES.map((loc) => {
                              const tr = item.translations?.[loc];
                              const badge = getTranslationBadge(loc, Boolean(tr?.title?.trim()), {
                                status: tr?.status,
                                isStale: tr?.isStale,
                                updatedAt: tr?.updatedAt,
                              });
                              const titleTip = `${LOCALE_LABELS[loc].full}: ${badge.label}${
                                tr?.updatedAt ? ` · ${new Date(tr.updatedAt).toLocaleString('zh-CN')}` : ''
                              }`;
                              return (
                                <span
                                  key={loc}
                                  title={titleTip}
                                  className={`inline-flex items-center rounded border px-1 py-0 text-[10px] leading-4 ${badge.className}`}
                                >
                                  {LOCALE_LABELS[loc].short}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${km.badgeClass}`}>
                              {km.label}
                            </span>
                            {isGauntlet ? (
                              <span className="text-[12px] font-medium text-[var(--xq-text-primary)]">
                                {gRealmOpt ? gRealmOpt.shortLabel : gRealmKey} · 第{gNodeOrder}关
                              </span>
                            ) : (
                              item.categoryLabel && (
                                <span className="text-[12px] text-[var(--xq-text-secondary)]">
                                  {item.categoryLabel}
                                </span>
                              )
                            )}
                          </div>
                          {isGauntlet && (
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                              <span className="font-mono text-[var(--xq-text-muted)]">{gNodeKey}</span>
                              <span
                                className={`inline-flex items-center gap-0.5 rounded border px-1 py-0 font-mono-num ${
                                  gPool.length > 1
                                    ? 'border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
                                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)]'
                                }`}
                                title={
                                  gPool.length > 1
                                    ? `该节点题池共 ${gPool.length} 题，当前第 ${gPoolIdx + 1} 题（第 1 题为主展示题）`
                                    : '当前节点仅 1 题，可点击右侧按钮追加题池'
                                }
                              >
                                <Layers className="h-2.5 w-2.5" />
                                {gPool.length > 1
                                  ? `池 ${gPoolIdx + 1}/${gPool.length}${gPoolIdx === 0 ? ' 主' : ''}`
                                  : '单题'}
                              </span>
                              <span className="rounded border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-1 py-0 text-[var(--xq-text-muted)]">
                                {gVerifyMode === 'mate' ? '绝杀' : '战术'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleTier(item)}
                            title="点击切换 Free / Pro"
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 cursor-pointer ${
                              item.accessTier === 'pro'
                                ? 'border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]'
                                : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)]'
                            }`}
                          >
                            {item.accessTier === 'pro' ? 'Pro 会员' : 'Free 免费'}
                          </button>
                        </td>
                        <td className="px-3 py-3 font-mono-num text-[12px] text-[var(--xq-text-secondary)] whitespace-nowrap">
                          <span>{item.solutionIccs.length} 半步</span>
                          <span className="ml-2 text-[11px] text-[var(--xq-text-muted)]">#{item.sortOrder}</span>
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
                                  hint: extractHint(item.meta) || undefined,
                                  fen: item.fen,
                                  moves: item.solutionIccs,
                                })
                              }
                              className="rounded-md p-1.5 text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                              title="棋盘预览"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            {isGauntlet && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openAppendToGauntletNodePool(item)}
                                className="rounded-md p-1.5 text-[var(--xq-amber)] hover:bg-[var(--xq-amber-soft)] disabled:opacity-50 cursor-pointer"
                                title={`同节点（${gNodeKey}）追加新题到题池`}
                              >
                                <Layers className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditor(item)}
                              className="rounded-md p-1.5 text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-accent)] disabled:opacity-50 cursor-pointer"
                              title="编辑题目"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(item)}
                              className="rounded-md p-1.5 text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)] disabled:opacity-50 cursor-pointer"
                              title={item.isActive ? '停用下架（保留墓碑）' : '重新上架'}
                            >
                              {item.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeleteTarget(item)}
                              className="rounded-md p-1.5 text-[var(--xq-text-muted)] hover:bg-[var(--xq-crimson-soft)] hover:text-[var(--xq-crimson)] disabled:opacity-50 cursor-pointer"
                              title="物理彻底删除"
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

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--xq-border)]">
              {pagedItems.map((item) => {
                const km = KIND_META[item.kind] || KIND_META.tactic;
                const isBusy = busyKey === item.itemKey;
                const isGauntlet = item.kind === 'gauntlet';
                const gRealmKey = isGauntlet ? getGauntletRealmKey(item) : '';
                const gRealmOpt = isGauntlet
                  ? GAUNTLET_REALM_OPTIONS.find((r) => r.key === gRealmKey)
                  : undefined;
                const gNodeKey = isGauntlet ? getGauntletNodeKey(item) : '';
                const gNodeOrder = isGauntlet ? getGauntletNodeOrder(item) : 0;
                const gPool = isGauntlet ? gauntletStats.poolByNodeKey.get(gNodeKey) || [item] : [];
                const gPoolIdx = isGauntlet ? gPool.findIndex((p) => p.itemKey === item.itemKey) : -1;
                return (
                  <article key={item.itemKey} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--xq-text-primary)] truncate">
                          {item.title}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--xq-text-muted)] truncate">
                          {item.itemKey}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[11px] font-medium ${
                          item.isActive ? 'text-[var(--xq-jade)]' : 'text-[var(--xq-text-muted)]'
                        }`}
                      >
                        {item.isActive ? '已上架' : '已停用'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${km.badgeClass}`}>
                        {km.label}
                      </span>
                      {isGauntlet ? (
                        <>
                          <span className="text-[11px] font-medium text-[var(--xq-text-primary)]">
                            {gRealmOpt ? gRealmOpt.shortLabel : gRealmKey} · 第{gNodeOrder}关
                          </span>
                          <span className="rounded border border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] px-1 py-0 font-mono-num text-[10px] text-[var(--xq-amber)]">
                            {gPool.length > 1 ? `池 ${gPoolIdx + 1}/${gPool.length}` : gNodeKey}
                          </span>
                        </>
                      ) : (
                        getPuzzleCategoryLabel(item) && (
                          <span className="text-[11px] text-[var(--xq-text-secondary)]">
                            {getPuzzleCategoryLabel(item)}
                          </span>
                        )
                      )}
                      {TARGET_LOCALES.map((loc) => {
                        const tr = item.translations?.[loc];
                        const badge = getTranslationBadge(loc, Boolean(tr?.title?.trim()), {
                          status: tr?.status,
                          isStale: tr?.isStale,
                        });
                        return (
                          <span
                            key={loc}
                            className={`rounded border px-1 py-0 text-[10px] leading-4 ${badge.className}`}
                          >
                            {LOCALE_LABELS[loc].short}
                          </span>
                        );
                      })}
                      <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                        · {item.solutionIccs.length} 半步 · #{item.sortOrder}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1.5 border-t border-[var(--xq-border)]">
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewBoard({
                            title: item.title,
                            subtitle: `${km.label} · ${item.categoryLabel || item.category}`,
                            hint: extractHint(item.meta) || undefined,
                            fen: item.fen,
                            moves: item.solutionIccs,
                          })
                        }
                        className="rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[11px] text-[var(--xq-text-secondary)]"
                      >
                        预览
                      </button>
                      {isGauntlet && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openAppendToGauntletNodePool(item)}
                          className="rounded-md border border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] px-2.5 py-1 text-[11px] text-[var(--xq-amber)]"
                        >
                          同节点加题
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditor(item)}
                        className="rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[11px] text-[var(--xq-text-primary)]"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleTier(item)}
                        className="rounded-md border border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] px-2.5 py-1 text-[11px] text-[var(--xq-amber)]"
                      >
                        {item.accessTier === 'pro' ? 'Pro' : 'Free'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(item)}
                        className="rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[11px] text-[var(--xq-text-secondary)]"
                      >
                        {item.isActive ? '停用' : '上架'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(item)}
                        className="rounded-md border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-2.5 py-1 text-[11px] text-[var(--xq-crimson)]"
                      >
                        删除
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Pagination */}
      {filteredItems.length > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-3 text-[12px]">
          <span className="font-mono-num text-[var(--xq-text-muted)]">
            第 {safePage} / {totalPages} 页 · 共 {filteredItems.length} 题
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>上一页</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] disabled:opacity-40 cursor-pointer"
            >
              <span>下一页</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Single-Puzzle Edit Drawer */}
      <ResponsiveDrawer
        open={Boolean(editItem)}
        title={
          editItem
            ? isCreatingNew
              ? '新建破阵图题目'
              : `编辑训练题 · ${editItem.itemKey}`
            : '编辑训练题'
        }
        subtitle="保存前会经过服务端象棋规则引擎校验 FEN、着法合法性与破阵图强制将死"
        onClose={() => {
          if (!savingEdit) setEditItem(null);
        }}
      >
        {editItem && (
          <form onSubmit={handleSaveEdit} className="space-y-4 text-[13px]">
            {isCreatingNew && (
              <label className="block space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">题目主键 (itemKey)</span>
                <input
                  type="text"
                  required
                  value={editItemKeyInput}
                  onChange={(e) => setEditItemKeyInput(e.target.value)}
                  placeholder="如：g1-6"
                  className={`${INPUT_CLS} font-mono`}
                />
              </label>
            )}

            <LocaleTabsEditor
              fields={editKind === 'gauntlet' ? GAUNTLET_LOCALE_FIELDS : TRAINING_LOCALE_FIELDS}
              values={editLocaleValues}
              statuses={buildLocaleStatusesFromItem(editItem)}
              onChange={setEditLocaleValues}
              api={api}
              entityType="training_puzzle"
              entityId={editItem.itemKey}
              onNotify={onNotify}
              onAfterRemoteAction={async () => {
                await onReload();
                onDataMutated();
              }}
              compact
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">所属栏目</span>
                <select
                  value={editKind}
                  onChange={(e) => setEditKind(e.target.value as TrainingPuzzleKind)}
                  className={INPUT_CLS}
                >
                  <option value="tactic">杀法百科</option>
                  <option value="endgame">残局定式</option>
                  <option value="blindfold">盲棋心算</option>
                  <option value="anti_trap">反陷阱</option>
                  <option value="daily">每日精选</option>
                  <option value="gauntlet">破阵图</option>
                  <option value="assessment">棋力评测</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">权限层级</span>
                <select
                  value={editTier}
                  onChange={(e) => setEditTier(e.target.value as 'free' | 'pro')}
                  className={INPUT_CLS}
                >
                  <option value="free">Free 免费</option>
                  <option value="pro">Pro 会员</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">难度等级 (difficulty)</span>
                <select
                  value={editDifficulty}
                  onChange={(e) => setEditDifficulty(e.target.value as DifficultyCode)}
                  className={INPUT_CLS}
                >
                  <option value="basic">basic · 初阶</option>
                  <option value="intermediate">intermediate · 进阶</option>
                  <option value="hard">hard · 高阶</option>
                  <option value="master">master · 大师</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">分类代码 (category)</span>
                <input
                  type="text"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className={`${INPUT_CLS} font-mono`}
                />
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">专题包标签 (packTag)</span>
                <input
                  type="text"
                  value={editPackTag}
                  onChange={(e) => setEditPackTag(e.target.value)}
                  className={`${INPUT_CLS} font-mono`}
                />
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">排序值 (sortOrder)</span>
                <input
                  type="number"
                  value={editSortOrder}
                  onChange={(e) => setEditSortOrder(e.target.value)}
                  className={`${INPUT_CLS} font-mono-num`}
                />
              </label>

              <label className="space-y-1">
                <span className="text-[12px] text-[var(--xq-text-secondary)]">首步等价正着白名单（可选，限非杀法题）</span>
                <input
                  type="text"
                  value={editAcceptedFirstMove}
                  onChange={(e) => setEditAcceptedFirstMove(e.target.value)}
                  placeholder="例如 g3g4（最多 1 个额外 ICCS）"
                  className={`${INPUT_CLS} font-mono`}
                />
              </label>
            </div>

            {editKind === 'gauntlet' && (() => {
              const existingRealmNodes = gauntletStats.nodesByRealm.get(editGauntletRealmKey) || [];
              const matchingPool = gauntletStats.poolByNodeKey.get(editGauntletNodeKey.trim()) || [];
              const otherPoolCount = matchingPool.filter((p) => p.itemKey !== (isCreatingNew ? editItemKeyInput.trim() : editItem.itemKey)).length;
              return (
              <div className="rounded-xl border border-[var(--xq-amber)]/35 bg-[var(--xq-bg-canvas)] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12px] font-semibold text-[var(--xq-amber)]">
                    破阵图专属配置（四语共享 · 支持同节点多题池）
                  </div>
                  <span className="text-[11px] text-[var(--xq-text-muted)]">
                    须红先 (w) · 同 nodeKey 自动折叠为多题池
                  </span>
                </div>
                {existingRealmNodes.length > 0 && (
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[var(--xq-text-muted)]">
                      快捷挂入本境已有节点（选填，选中将自动填充 nodeKey / 关序 / 关卡类型 / 印字）
                    </span>
                    <select
                      value={
                        existingRealmNodes.some((n) => n.nodeKey === editGauntletNodeKey.trim())
                          ? editGauntletNodeKey.trim()
                          : ''
                      }
                      onChange={(e) => {
                        const chosen = existingRealmNodes.find((n) => n.nodeKey === e.target.value);
                        if (!chosen) return;
                        setEditGauntletNodeKey(chosen.nodeKey);
                        setEditGauntletNodeOrder(String(chosen.nodeOrder));
                        setEditGauntletSlotType(chosen.slotType);
                        setEditGauntletPieceChar(chosen.pieceChar);
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="">— 新建独立节点或手动填写下方 nodeKey —</option>
                      {existingRealmNodes.map((n) => (
                        <option key={n.nodeKey} value={n.nodeKey}>
                          第 {n.nodeOrder} 关 · {n.title}（{n.nodeKey} · 当前 {n.count} 题）
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-2 text-[11px] text-[var(--xq-text-secondary)]">
                  {otherPoolCount > 0 ? (
                    <span>
                      当前节点 <code className="font-mono text-[var(--xq-amber)]">{editGauntletNodeKey.trim()}</code> 已有{' '}
                      <strong className="text-[var(--xq-text-primary)]">{otherPoolCount}</strong> 道其他题目；保存后将按{' '}
                      <code className="font-mono">sortOrder</code> 升序折叠为多题池（首题为节点主展示题）。
                    </span>
                  ) : (
                    <span>
                      当前 <code className="font-mono text-[var(--xq-text-primary)]">{editGauntletNodeKey.trim() || '未填写'}</code>{' '}
                      为独立节点首题；如需同一关挂多道题，复用相同 <code className="font-mono">nodeKey</code> 即可。
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[12px] text-[var(--xq-text-secondary)]">所属境界 (realmKey)</span>
                    <select
                      value={editGauntletRealmKey}
                      onChange={(e) => {
                        setEditGauntletRealmKey(e.target.value);
                        setEditCategory(e.target.value);
                      }}
                      className={INPUT_CLS}
                    >
                      {GAUNTLET_REALM_OPTIONS.map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px] text-[var(--xq-text-secondary)]">节点进度键 (nodeKey)</span>
                    <input
                      type="text"
                      value={editGauntletNodeKey}
                      onChange={(e) => setEditGauntletNodeKey(e.target.value)}
                      placeholder="如：realm_1_node_1"
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px] text-[var(--xq-text-secondary)]">本境关序 (nodeOrder)</span>
                    <input
                      type="number"
                      min={1}
                      value={editGauntletNodeOrder}
                      onChange={(e) => setEditGauntletNodeOrder(e.target.value)}
                      className={`${INPUT_CLS} font-mono-num`}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px] text-[var(--xq-text-secondary)]">关卡类型 (slotType)</span>
                    <select
                      value={editGauntletSlotType}
                      onChange={(e) => setEditGauntletSlotType(e.target.value)}
                      className={INPUT_CLS}
                    >
                      {GAUNTLET_SLOT_OPTIONS.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px] text-[var(--xq-text-secondary)]">棋子印字 (pieceChar)</span>
                    <input
                      type="text"
                      maxLength={2}
                      value={editGauntletPieceChar}
                      onChange={(e) => setEditGauntletPieceChar(e.target.value)}
                      placeholder="車 / 馬 / 炮 / 兵 / 象 / 帥"
                      className={INPUT_CLS}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px] text-[var(--xq-text-secondary)]">服务端验题门禁 (verifyMode)</span>
                    <select
                      value={editGauntletVerifyMode}
                      onChange={(e) => setEditGauntletVerifyMode(e.target.value === 'tactic' ? 'tactic' : 'mate')}
                      className={INPUT_CLS}
                    >
                      <option value="mate">mate · 强制将死校验（推荐）</option>
                      <option value="tactic">tactic · 走法合法校验（避坑/残局）</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px] text-[var(--xq-text-secondary)]">正解后 AI 陪练回合 (sparringRounds)</span>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={editGauntletSparringRounds}
                      onChange={(e) => setEditGauntletSparringRounds(e.target.value)}
                      className={`${INPUT_CLS} font-mono-num`}
                    />
                  </label>
                </div>
              </div>
              );
            })()}

            <label className="block space-y-1">
              <span className="text-[12px] text-[var(--xq-text-secondary)]">FEN 局面</span>
              <input
                type="text"
                required
                value={editFen}
                onChange={(e) => setEditFen(e.target.value)}
                className={`${INPUT_CLS} font-mono text-[12px]`}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[12px] text-[var(--xq-text-secondary)]">
                正解着法（ICCS，空格或逗号分隔，共 {previewEditMoves.length} 半步）
              </span>
              <input
                type="text"
                required
                value={editMovesText}
                onChange={(e) => setEditMovesText(e.target.value)}
                className={`${INPUT_CLS} font-mono text-[12px]`}
              />
            </label>

            <label className="inline-flex items-center gap-2 text-[12px] text-[var(--xq-text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="accent-[var(--xq-accent-bg)]"
              />
              <span>上架展示（取消勾选则保留墓碑并停用）</span>
            </label>

            {editFen.trim() && (
              <div className="pt-2 border-t border-[var(--xq-border)] space-y-2.5">
                <div className="text-[12px] text-[var(--xq-text-muted)]">实时局面预览与引擎质检</div>
                <XiangqiMiniBoard fen={editFen.trim()} moves={previewEditMoves} />
                <WasmAuditBar compact onNotify={onNotify} />
                <SinglePuzzleAuditCard
                  status={wasmStatus}
                  running={singleAuditRunning}
                  report={singleAuditReport}
                  onRerun={() => void runSinglePuzzleAudit()}
                  onApplyEngineFirstMove={handleApplyEngineFirstMove}
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--xq-border)]">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditItem(null)}
                className="rounded-lg border border-[var(--xq-border)] px-4 py-2 text-[12px] font-medium text-[var(--xq-text-secondary)] cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-[12px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {savingEdit ? '校验并保存中…' : '保存修改'}
              </button>
            </div>
          </form>
        )}
      </ResponsiveDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="物理彻底删除专项训练题"
        description={
          deleteTarget
            ? `确认从数据库永久删除「${deleteTarget.title}」（${deleteTarget.itemKey}）吗？此操作不可恢复。`
            : ''
        }
        impacts={[
          '物理删除适合清理误导入的测试/脏数据；如仅需让已缓存客户端增量下架，请优先使用「停用」按钮保留墓碑。',
          '该操作将记录至安全审计日志（content.training_puzzle_deleted）。',
        ]}
        danger
        confirmLabel="确认物理删除"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmHardDelete}
      />

      <ConfirmDialog
        open={pendingHighRiskSave}
        title="引擎质检发现高危问题，确认仍要保存？"
        description="浏览器 WASM 引擎（MultiPV=2）检测到本题可能存在一步杀漏算、首着劣着或陷阱配置反向等问题。"
        impacts={(singleAuditReport?.issues || []).map((it) => `${it.title}：${it.detail}`)}
        danger
        confirmLabel="忽略预警，仍要保存"
        loading={savingEdit}
        onCancel={() => setPendingHighRiskSave(false)}
        onConfirm={() => void executeSaveEdit()}
      />

      <ConfirmDialog
        open={Boolean(batchDeleteTargets && batchDeleteTargets.length > 0)}
        title={`批量物理删除 ${batchDeleteTargets?.length ?? 0} 道专项训练题`}
        description={
          batchDeleteTargets
            ? `确认从数据库永久删除这 ${batchDeleteTargets.length} 道题目吗？此操作不可恢复。`
            : ''
        }
        impacts={[
          ...(batchDeleteTargets || [])
            .slice(0, 5)
            .map((it) => `${it.itemKey} · ${getPuzzleDisplayTitle(it)}`),
          ...(batchDeleteTargets && batchDeleteTargets.length > 5
            ? [`…… 以及其余 ${batchDeleteTargets.length - 5} 道题目`]
            : []),
          '物理删除适合清理质检高危或误导入的脏数据；操作将逐条写入安全审计日志。',
        ]}
        danger
        confirmLabel={`确认永久删除 (${batchDeleteTargets?.length ?? 0})`}
        loading={batchDeleting}
        onCancel={() => {
          if (!batchDeleting) setBatchDeleteTargets(null);
        }}
        onConfirm={() => void handleConfirmBatchDelete()}
      />

      <ConfirmDialog
        open={Boolean(pendingHighRiskImport)}
        title="小批量深度质检发现高危题目，确认仍要导入？"
        description={
          pendingHighRiskImport
            ? `共检测到 ${pendingHighRiskImport.highCount} 道高危题目（可能存在漏算、错着或陷阱反向）。建议点击取消，直接在上方质检报告里点「一键剔除高危题」、「仅保留通过题」或逐题「不导入 / 改首着」。`
            : ''
        }
        impacts={[
          '古典排局或特殊教学题允许人工确认后强行入库，服务端仍会执行权威棋规合法性校验。',
        ]}
        danger
        confirmLabel="仍要批量导入"
        loading={importing}
        onCancel={() => setPendingHighRiskImport(null)}
        onConfirm={() => {
          if (pendingHighRiskImport) {
            void executeConfirmImport(pendingHighRiskImport.list);
          }
        }}
      />

      <BatchTranslateModal
        open={translateModalOpen}
        entityType="training_puzzle"
        entityLabel="专项训练题库"
        api={api}
        selectedEntityIds={Array.from(selectedKeys)}
        allEntityIds={items.map((it) => it.itemKey)}
        pendingEntityIds={pendingTranslationIds}
        pendingEstimate={pendingTranslationItems}
        initialScope={translateInitialScope}
        onClose={() => setTranslateModalOpen(false)}
        onProgressReload={async () => {
          await onReload();
          onDataMutated();
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
