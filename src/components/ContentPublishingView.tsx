import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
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
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  addDaysToIsoDate,
  getTodayIsoUtc8,
  resolveDailyPuzzleForDate,
} from '../lib/adminLogic';
import { formatDateShort, formatDateTime } from '../lib/format';
import { parseXiangqiGame } from '../lib/xiangqiPgn';
import type { AdminApiClient } from '../services/adminApi';
import {
  generatePackSlug,
  PACK_GAME_CATEGORY_LABELS,
  type PackGameCategory,
} from '../lib/i18nHelpers';
import {
  ALL_LOCALES,
  TARGET_LOCALES,
  type ContentPack,
  type ContentPackGame,
  type DailyPuzzleOverride,
  type DailyPuzzleResolution,
  type DailyPuzzleThemeScope,
  type ImportPuzzlePoolInputItem,
  type LocaleCode,
  type PackCategory,
  type PackStatus,
  type PackTier,
  type PackTranslationDto,
  type PreviewPackGamesResponse,
  type PuzzleCategory,
  type PuzzleDifficulty,
  type PuzzlePoolItem,
  type PuzzleSideToMove,
  type PuzzleTranslationDto,
  type ToastItem,
} from '../types/admin';
import { BatchTranslateModal } from './BatchTranslateModal';
import { ConfirmDialog } from './ConfirmDialog';
import {
  createEmptyLocaleValues,
  getTranslationBadge,
  LOCALE_LABELS,
  LocaleTabsEditor,
  type LocaleFieldSpec,
  type LocaleMetaStatus,
  type LocaleRecordValue,
} from './LocaleTabsEditor';
import { MoveCommentsTranslator } from './MoveCommentsTranslator';
import { SelectDropdown, type SelectOption } from './SelectDropdown';
import {
  DAILY_THEME_LABEL,
  DailyPuzzleFestivalFields,
  DailyPuzzleOverrideI18nModal,
} from './DailyPuzzleFestivalFields';
import { XiangqiMiniBoard } from './XiangqiMiniBoard';

const PACK_I18N_FIELDS: LocaleFieldSpec[] = [
  { key: 'title', label: '谱包名称', placeholder: '如：橘中秘全本精注', requiredInSource: true },
];

const PUZZLE_I18N_FIELDS: LocaleFieldSpec[] = [
  { key: 'title', label: '题目名称', placeholder: '如：双车错杀', requiredInSource: true },
  { key: 'sourceLabel', label: '出处 / 专题标签', placeholder: '如：基础杀法 100 题' },
  { key: 'hint', label: '解题思路提示', placeholder: '如：先弃车引离底士，再以重炮绝杀。' },
  { key: 'badge', label: '节日 / 特辑徽章（选填）', placeholder: '如：中秋特辑 / Mid-Autumn Special' },
  { key: 'stampText', label: '印章短字（选填，1~2字）', placeholder: '如：春 / 赏 / 彩蛋' },
  { key: 'eggNote', label: '过关彩蛋寄语（选填）', placeholder: '如：花好月圆，妙手连珠！' },
];

type ContentSubView = 'pool' | 'overrides' | 'packs';

interface ContentPublishingViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  mode?: 'packs' | 'daily';
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onDataMutated: () => void;
}

interface BoardPreviewTarget {
  title: string;
  subtitle?: string;
  hint?: string;
  pgn?: string;
  fen?: string;
  moves?: string[];
  redFallback?: string;
  blackFallback?: string;
}

interface PendingConfirmState {
  title: string;
  description: string;
  impacts?: string[];
  danger?: boolean;
  confirmLabel?: string;
  action: () => Promise<void>;
}

const PACK_CATEGORY_OPTIONS: SelectOption<PackCategory>[] = [
  { value: 'modern', label: '现代名局', description: '名家代表局、甲级联赛与现代大赛精讲' },
  { value: 'ancient', label: '古谱名局', description: '橘中秘、梅花谱、适情雅趣、竹香斋等' },
  { value: 'opening', label: '开局定式', description: '主流布局体系、变着树与开局飞刀' },
  { value: 'endgame', label: '经典残局', description: '实用残局、经典排局与古谱残局赏析' },
];

const PACK_TIER_OPTIONS: SelectOption<PackTier>[] = [
  { value: 'free', label: '免费开放', badgeText: '免费', badgeTone: 'jade' },
  { value: 'member', label: '会员专享', badgeText: '会员', badgeTone: 'amber' },
];

const PUZZLE_CATEGORY_OPTIONS: SelectOption<PuzzleCategory>[] = [
  { value: 'tactics', label: '战术杀法' },
  { value: 'endgame', label: '实用残局' },
  { value: 'ancient', label: '江湖古谱' },
];

const PUZZLE_DIFFICULTY_OPTIONS: SelectOption<PuzzleDifficulty>[] = [
  { value: '基础', label: '基础' },
  { value: '进阶', label: '进阶' },
  { value: '高难', label: '高难' },
  { value: '宗师', label: '宗师' },
];

const PUZZLE_STAR_OPTIONS: SelectOption<string>[] = [
  { value: '1', label: '1 星 · 入门' },
  { value: '2', label: '2 星 · 常规' },
  { value: '3', label: '3 星 · 进阶' },
  { value: '4', label: '4 星 · 挑战' },
  { value: '5', label: '5 星 · 宗师' },
];

const PUZZLE_SIDE_OPTIONS: SelectOption<PuzzleSideToMove>[] = [
  { value: 'red', label: '红先', badgeText: '红方', badgeTone: 'crimson' },
  { value: 'black', label: '黑先', badgeText: '黑方', badgeTone: 'muted' },
];

const OVERRIDE_STATUS_OPTIONS: SelectOption<'published' | 'draft'>[] = [
  { value: 'published', label: '已发布（当日优先生效）', badgeText: '生效', badgeTone: 'jade' },
  { value: 'draft', label: '草稿（暂不覆盖轮播）', badgeText: '草稿', badgeTone: 'muted' },
];

const PACK_CATEGORY_LABEL: Record<PackCategory, string> = {
  modern: '现代名局',
  ancient: '古谱名局',
  opening: '开局定式',
  endgame: '经典残局',
};

const PUZZLE_CATEGORY_LABEL: Record<PuzzleCategory, string> = {
  tactics: '战术杀法',
  endgame: '实用残局',
  ancient: '江湖古谱',
};

const SAMPLE_POOL_JSON = JSON.stringify(
  [
    {
      title: '双车错 · 闷宫绝杀',
      category: 'tactics',
      difficulty: '基础',
      stars: 2,
      fen: '3ak4/4a4/9/2R6/9/9/9/9/4R4/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['c6c9'],
      hint: '左车直下底线控制将门，右车配合完成双车错。',
      sourceLabel: '基础杀法 100 题',
    },
    {
      title: '重炮绝杀 · 中路锁喉',
      category: 'tactics',
      difficulty: '进阶',
      stars: 3,
      fen: '4k4/4a4/9/9/9/9/4C4/9/3C5/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['d1e1'],
      hint: '底炮平中路构成重炮杀势，黑将无解。',
      sourceLabel: '实用杀法精选',
    },
  ],
  null,
  2,
);

const SAMPLE_MULTI_PGN = `[Event "2026 全国象棋甲级联赛 · 经典名局"]
[Red "王天一"]
[Black "郑惟桐"]
[Opening "仙人指路对卒底炮"]
[Result "1-0"]
1. g3g4 {兵三进一} h7e7 {炮8平5} 2. b0c2 {马八进七} b9c7 {马2进3} 3. a0b0 {车九平八} a9b9 {车1平2}

[Event "橘中秘 · 顺炮直车破横车"]
[Red "朱晋桢"]
[Black "古谱定式"]
[Opening "顺炮直车对横车"]
[Result "1-0"]
1. h2e2 {炮二平五} h7e7 {炮8平5} 2. h0g2 {马二进三} h9g7 {马8进7} 3. i0h0 {车一平二} i9i8 {车9进1}`;

function parseIccsInput(raw: string): string[] {
  return raw
    .split(/[\s,，;；]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function formatPackStatus(status: PackStatus): { label: string; toneClass: string } {
  if (status === 'published') {
    return { label: '已发布', toneClass: 'text-[var(--xq-jade)] font-medium' };
  }
  if (status === 'archived') {
    return { label: '已归档', toneClass: 'text-[var(--xq-text-muted)]' };
  }
  return { label: '草稿', toneClass: 'text-[var(--xq-amber)] font-medium' };
}

export function ContentPublishingView({
  api,
  refreshSignal,
  mode,
  onNotify,
  onDataMutated,
}: ContentPublishingViewProps) {
  const todayIso = useMemo(() => getTodayIsoUtc8(), []);

  // Sub-view navigation
  const [subView, setSubView] = useState<ContentSubView>(mode === 'packs' ? 'packs' : 'pool');

  useEffect(() => {
    if (mode === 'packs') {
      setSubView('packs');
    } else if (mode === 'daily') {
      setSubView((prev) => (prev === 'packs' ? 'pool' : prev));
    }
  }, [mode]);

  // Core data state
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [poolItems, setPoolItems] = useState<PuzzlePoolItem[]>([]);
  const [overrides, setOverrides] = useState<DailyPuzzleOverride[]>([]);
  const [packs, setPacks] = useState<ContentPack[]>([]);

  // 2-tier hit simulator state
  const [previewDate, setPreviewDate] = useState<string>(todayIso);
  const [liveResolution, setLiveResolution] = useState<DailyPuzzleResolution | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Pool filters & batch JSON import
  const [poolQuery, setPoolQuery] = useState('');
  const [poolStatusFilter, setPoolStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [showPoolImporter, setShowPoolImporter] = useState(false);
  const [poolJsonText, setPoolJsonText] = useState('');
  const [importingPool, setImportingPool] = useState(false);

  // Holiday override upsert form
  const overrideFormRef = useRef<HTMLDivElement | null>(null);
  const [dpDate, setDpDate] = useState<string>(todayIso);
  const [dpTitle, setDpTitle] = useState('');
  const [dpCategory, setDpCategory] = useState<PuzzleCategory>('tactics');
  const [dpDifficulty, setDpDifficulty] = useState<PuzzleDifficulty>('进阶');
  const [dpStars, setDpStars] = useState<string>('3');
  const [dpSideToMove, setDpSideToMove] = useState<PuzzleSideToMove>('red');
  const [dpStatus, setDpStatus] = useState<'published' | 'draft'>('published');
  const [dpSourceLabel, setDpSourceLabel] = useState('节日/赛事特辑');
  const [dpFen, setDpFen] = useState('3ak4/4a4/9/2R6/9/9/9/9/3R5/4K4 w - - 0 1');
  const [dpSolutionRaw, setDpSolutionRaw] = useState('c6c9');
  const [dpHint, setDpHint] = useState('');
  const [dpTheme, setDpTheme] = useState<string>('');
  const [dpThemeScope, setDpThemeScope] = useState<DailyPuzzleThemeScope>('translated_only');
  const [dpBadge, setDpBadge] = useState('');
  const [dpStampText, setDpStampText] = useState('');
  const [dpEggNote, setDpEggNote] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  // Content packs filters & creator
  const [packQuery, setPackQuery] = useState('');
  const [packTierFilter, setPackTierFilter] = useState<'all' | PackTier>('all');
  const [showPackCreator, setShowPackCreator] = useState(false);
  const [packTitle, setPackTitle] = useState('');
  const [packCategory, setPackCategory] = useState<PackCategory>('modern');
  const [packTier, setPackTier] = useState<PackTier>('free');
  const [creatingPack, setCreatingPack] = useState(false);

  // Pool pagination (50 per page)
  const POOL_PAGE_SIZE = 50;
  const [poolPage, setPoolPage] = useState(1);

  // Edit pack metadata modal
  const [editingPack, setEditingPack] = useState<ContentPack | null>(null);
  const [editPackTitle, setEditPackTitle] = useState('');
  const [editPackCategory, setEditPackCategory] = useState<PackCategory>('modern');
  const [editPackTier, setEditPackTier] = useState<PackTier>('free');
  const [savingPackEdit, setSavingPackEdit] = useState(false);

  // Pack games drawer
  const [activePack, setActivePack] = useState<ContentPack | null>(null);
  const [packGames, setPackGames] = useState<ContentPackGame[]>([]);
  const [packGamesLoading, setPackGamesLoading] = useState(false);

  // 4-locale modal editors for packs, games, and pool items
  const [editingPackI18n, setEditingPackI18n] = useState<{
    pack: ContentPack;
    values: Record<LocaleCode, LocaleRecordValue>;
    statuses: Partial<Record<LocaleCode, LocaleMetaStatus>>;
  } | null>(null);
  const [savingPackI18n, setSavingPackI18n] = useState(false);

  const [editingPoolI18n, setEditingPoolI18n] = useState<{
    item: PuzzlePoolItem;
    values: Record<LocaleCode, LocaleRecordValue>;
    statuses: Partial<Record<LocaleCode, LocaleMetaStatus>>;
  } | null>(null);
  const [savingPoolI18n, setSavingPoolI18n] = useState(false);

  const [editingOverrideI18n, setEditingOverrideI18n] = useState<{
    item: DailyPuzzleOverride;
    values: Record<LocaleCode, LocaleRecordValue>;
    statuses: Partial<Record<LocaleCode, LocaleMetaStatus>>;
  } | null>(null);
  const [savingOverrideI18n, setSavingOverrideI18n] = useState(false);

  const [translatingGame, setTranslatingGame] = useState<ContentPackGame | null>(null);
  const [pgnImportText, setPgnImportText] = useState('');
  const [importDefaultCategory, setImportDefaultCategory] = useState<PackGameCategory>('modern');
  const [importingPgn, setImportingPgn] = useState(false);
  const [previewingPgn, setPreviewingPgn] = useState(false);
  const [pgnPreview, setPgnPreview] = useState<PreviewPackGamesResponse | null>(null);
  const [updatingGameId, setUpdatingGameId] = useState<string | null>(null);
  const [batchTranslateMode, setBatchTranslateMode] = useState<'packs' | 'pack_games' | null>(null);

  // Board inspection modal & confirmation dialog
  const [boardPreview, setBoardPreview] = useState<BoardPreviewTarget | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Load all content publishing resources
  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [poolRes, overridesRes, packsRes] = await Promise.all([
        api.getPuzzlePool(),
        api.getDailyPuzzles(),
        api.getContentPacks(),
      ]);
      setPoolItems(poolRes.puzzles);
      setOverrides(overridesRes.puzzles);
      setPacks(packsRes.packs);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '加载内容与谱包数据失败');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadAll();
  }, [loadAll, refreshSignal]);

  // Escape key closes board preview modal or pack drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingConfirm) return;
      if (boardPreview) {
        setBoardPreview(null);
      } else if (editingPack && !savingPackEdit) {
        setEditingPack(null);
      } else if (activePack) {
        setActivePack(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [boardPreview, editingPack, savingPackEdit, activePack, pendingConfirm]);

  // Instant local 2-tier hit resolution + Live backend preview sync
  const localResolution = useMemo(
    () => resolveDailyPuzzleForDate(previewDate, poolItems, overrides),
    [previewDate, poolItems, overrides],
  );

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(previewDate)) return;
    let cancelled = false;
    setPreviewLoading(true);
    api
      .previewDailyPuzzleHit(previewDate)
      .then((res) => {
        if (!cancelled) setLiveResolution(res);
      })
      .catch(() => {
        if (!cancelled) setLiveResolution(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, previewDate, poolItems, overrides]);

  const activeResolution = liveResolution || localResolution;

  // 7-day rolling schedule strip starting from UTC+8 today
  const sevenDaySchedule = useMemo(() => {
    return Array.from({ length: 7 }, (_, offset) => {
      const date = addDaysToIsoDate(todayIso, offset);
      const res = resolveDailyPuzzleForDate(date, poolItems, overrides);
      return { date, offset, res };
    });
  }, [todayIso, poolItems, overrides]);

  // Dynamic jump chips for published holiday overrides (max 3)
  const publishedOverrideChips = useMemo(
    () =>
      overrides
        .filter((o) => o.status === 'published')
        .sort((a, b) => a.puzzleDate.localeCompare(b.puzzleDate))
        .slice(0, 3),
    [overrides],
  );

  // Derived summary counts
  const enabledPoolCount = useMemo(() => poolItems.filter((p) => p.enabled).length, [poolItems]);
  const publishedOverridesCount = useMemo(
    () => overrides.filter((o) => o.status === 'published').length,
    [overrides],
  );
  const publishedPacksCount = useMemo(
    () => packs.filter((p) => p.status === 'published').length,
    [packs],
  );

  // Filtered pool items
  const filteredPool = useMemo(() => {
    const q = poolQuery.trim().toLowerCase();
    return poolItems.filter((item) => {
      if (poolStatusFilter === 'enabled' && !item.enabled) return false;
      if (poolStatusFilter === 'disabled' && item.enabled) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sourceLabel.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.solutionIccs.join(' ').toLowerCase().includes(q)
      );
    });
  }, [poolItems, poolQuery, poolStatusFilter]);

  useEffect(() => {
    setPoolPage(1);
  }, [poolQuery, poolStatusFilter]);

  const poolTotalPages = Math.max(1, Math.ceil(filteredPool.length / POOL_PAGE_SIZE));
  const safePoolPage = Math.min(poolPage, poolTotalPages);
  const pagedPool = useMemo(() => {
    const start = (safePoolPage - 1) * POOL_PAGE_SIZE;
    return filteredPool.slice(start, start + POOL_PAGE_SIZE);
  }, [filteredPool, safePoolPage]);

  const handleExportPoolJson = () => {
    const payload = filteredPool.map((item) => ({
      title: item.title,
      category: item.category,
      difficulty: item.difficulty,
      stars: item.stars,
      sourceLabel: item.sourceLabel,
      fen: item.fen,
      sideToMove: item.sideToMove,
      solutionIccs: item.solutionIccs,
      hint: item.hint,
      enabled: item.enabled,
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-puzzle-pool-${todayIso}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`已导出 ${payload.length} 道轮播题库 JSON`, 'success');
  };

  // Filtered packs
  const filteredPacks = useMemo(() => {
    const q = packQuery.trim().toLowerCase();
    return packs.filter((pack) => {
      if (packTierFilter !== 'all' && pack.tier !== packTierFilter) return false;
      if (!q) return true;
      return (
        pack.title.toLowerCase().includes(q) ||
        pack.slug.toLowerCase().includes(q) ||
        pack.subtitle.toLowerCase().includes(q) ||
        pack.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [packs, packQuery, packTierFilter]);

  // Live FEN & ICCS validation for Holiday Override form
  const parsedOverrideSolution = useMemo(() => parseIccsInput(dpSolutionRaw), [dpSolutionRaw]);
  const overrideFenCheck = useMemo(() => {
    if (!dpFen.trim()) {
      return { valid: false, error: '请输入初始局面 FEN 字符串', stepsCount: 0 };
    }
    const res = parseXiangqiGame({
      fen: dpFen.trim(),
      moves: parsedOverrideSolution,
    });
    return {
      valid: res.valid && parsedOverrideSolution.length > 0,
      error:
        parsedOverrideSolution.length === 0
          ? '请至少输入 1 步正解 ICCS 走法（如 c6c9）'
          : res.error,
      stepsCount: res.steps.length,
    };
  }, [dpFen, parsedOverrideSolution]);

  // Execute confirmed action safely
  const runConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setConfirmLoading(true);
    try {
      await pendingConfirm.action();
      setPendingConfirm(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作执行失败', 'error');
    } finally {
      setConfirmLoading(false);
    }
  };

  // --- Pool handlers ---
  const handlePoolJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPoolJsonText(String(reader.result || ''));
      onNotify(`已载入文件 ${file.name}，请核对后点击导入`, 'info');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleImportPool = async () => {
    const raw = poolJsonText.trim();
    if (!raw) {
      onNotify('请先粘贴 JSON 题库数组或上传 .json 文件', 'warning');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      onNotify('JSON 语法解析失败，请检查括号、引号与逗号格式', 'error');
      return;
    }
    const list: ImportPuzzlePoolInputItem[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { puzzles?: unknown[] })?.puzzles)
        ? ((parsed as { puzzles: ImportPuzzlePoolInputItem[] }).puzzles)
        : [];
    if (list.length === 0) {
      onNotify('未检测到有效的题库数组（需为 [...] 或 { "puzzles": [...] }）', 'warning');
      return;
    }

    setImportingPool(true);
    try {
      const res = await api.importPuzzlePool(list);
      onNotify(
        `批量导入完成：新增 ${res.importedCount} 题，重复跳过 ${res.skippedDuplicateCount} 题${res.invalidCount > 0 ? `，无效 ${res.invalidCount} 题` : ''}`,
        res.importedCount > 0 ? 'success' : 'info',
      );
      setPoolJsonText('');
      setShowPoolImporter(false);
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导入题库池失败', 'error');
    } finally {
      setImportingPool(false);
    }
  };

  const handleTogglePoolItem = async (item: PuzzlePoolItem) => {
    try {
      await api.updatePuzzlePoolItem(item.id, { enabled: !item.enabled });
      onNotify(
        !item.enabled ? `已恢复「${item.title}」参与每日自动轮播` : `已暂停「${item.title}」的轮播调度`,
        'success',
      );
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新题目轮播状态失败', 'error');
    }
  };

  const requestDeletePoolItem = (item: PuzzlePoolItem) => {
    setPendingConfirm({
      title: '从轮播题库池删除题目',
      description: `确认将「${item.title}」永久移出云端轮播题库池吗？`,
      impacts: [
        '删除后将从每日轮播队列中移除。',
        '如需临时停用而不删数据，建议直接使用「暂停」操作。',
      ],
      danger: true,
      confirmLabel: '确认删除',
      action: async () => {
        await api.deletePuzzlePoolItem(item.id);
        onNotify(`已从题库池移除「${item.title}」`, 'success');
        await loadAll();
        onDataMutated();
      },
    });
  };

  // --- Override handlers ---
  const handleJumpToOverrideForDate = (targetDate: string) => {
    const existing = overrides.find((o) => o.puzzleDate === targetDate);
    if (existing) {
      fillOverrideFormFromRecord(existing);
    } else {
      setDpDate(targetDate);
      setDpTitle('');
      setDpSourceLabel('节日/赛事特辑');
      setDpStatus('published');
      setDpTheme('');
      setDpThemeScope('translated_only');
      setDpBadge('');
      setDpStampText('');
      setDpEggNote('');
    }
    setSubView('overrides');
  };

  const fillOverrideFormFromRecord = (rec: DailyPuzzleOverride) => {
    setDpDate(rec.puzzleDate);
    setDpTitle(rec.title);
    setDpCategory(rec.category);
    setDpDifficulty(rec.difficulty);
    setDpStars(String(rec.stars));
    setDpSideToMove(rec.sideToMove);
    setDpStatus(rec.status);
    setDpSourceLabel(rec.sourceLabel);
    setDpFen(rec.fen);
    setDpSolutionRaw(rec.solutionIccs.join(', '));
    setDpHint(rec.hint);
    setDpTheme(rec.theme || '');
    setDpThemeScope(
      rec.themeScope === 'all' || rec.themeScope === 'zh_only'
        ? rec.themeScope
        : 'translated_only',
    );
    setDpBadge(rec.badge || '');
    setDpStampText(rec.stampText || '');
    setDpEggNote(rec.eggNote || '');
    overrideFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyResolvedToOverrideForm = () => {
    const res = resolveDailyPuzzleForDate(dpDate || todayIso, poolItems, overrides);
    setDpTitle(`${res.puzzle.title}（特辑版）`);
    setDpCategory(res.puzzle.category);
    setDpDifficulty(res.puzzle.difficulty);
    setDpStars(String(res.puzzle.stars));
    setDpSideToMove(res.puzzle.sideToMove);
    setDpFen(res.puzzle.fen);
    setDpSolutionRaw(res.puzzle.solutionIccs.join(', '));
    setDpHint(res.puzzle.hint);
    onNotify(`已填入 ${res.date} 当前排期题作为模板`, 'info');
  };

  const handleUpsertOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dpDate.trim())) {
      onNotify('日期格式须为 YYYY-MM-DD', 'warning');
      return;
    }
    if (!dpTitle.trim()) {
      onNotify('请填写节日插播题目名称', 'warning');
      return;
    }
    if (!overrideFenCheck.valid) {
      onNotify(overrideFenCheck.error || 'FEN 局面或正解走法校验未通过，无法发布', 'error');
      return;
    }

    setSavingOverride(true);
    try {
      await api.upsertDailyPuzzle({
        puzzleDate: dpDate.trim(),
        title: dpTitle.trim(),
        category: dpCategory,
        difficulty: dpDifficulty,
        stars: Number(dpStars) || 3,
        sourceLabel: dpSourceLabel.trim() || '节日/赛事特辑',
        status: dpStatus,
        fen: dpFen.trim(),
        sideToMove: dpSideToMove,
        solutionIccs: parsedOverrideSolution,
        hint: dpHint.trim(),
        theme: dpTheme.trim() ? dpTheme.trim() : null,
        themeScope: dpThemeScope,
        badge: dpBadge.trim() ? dpBadge.trim() : null,
        stampText: dpStampText.trim() ? dpStampText.trim() : null,
        eggNote: dpEggNote.trim() ? dpEggNote.trim() : null,
      });
      onNotify(`已保存 ${dpDate.trim()} 节日插播覆盖题`, 'success');
      setPreviewDate(dpDate.trim());
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存节日插播覆盖题失败', 'error');
    } finally {
      setSavingOverride(false);
    }
  };

  const requestDeleteOverride = (rec: DailyPuzzleOverride) => {
    setPendingConfirm({
      title: '删除节日插播覆盖题',
      description: `确认删除 ${rec.puzzleDate} 的指定插播题「${rec.title}」吗？`,
      impacts: [
        '删除后该日期将恢复题库池自动轮播。',
      ],
      danger: true,
      confirmLabel: '确认删除',
      action: async () => {
        await api.deleteDailyPuzzle(rec.id);
        onNotify(`已删除 ${rec.puzzleDate} 的插播覆盖题`, 'success');
        await loadAll();
        onDataMutated();
      },
    });
  };

  // --- Content pack handlers ---
  const handleCreatePack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packTitle.trim()) {
      onNotify('请填写谱包名称', 'warning');
      return;
    }
    setCreatingPack(true);
    try {
      const slug = generatePackSlug(packCategory);
      const { pack } = await api.createContentPack({
        slug,
        title: packTitle.trim(),
        category: packCategory,
        tier: packTier,
      });
      onNotify(`已创建草稿谱包「${pack.title}」，可立即导入 PGN 棋谱`, 'success');
      setPackTitle('');
      setShowPackCreator(false);
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '创建谱包失败', 'error');
    } finally {
      setCreatingPack(false);
    }
  };

  const openEditPackModal = (pack: ContentPack) => {
    setEditingPack(pack);
    setEditPackTitle(pack.title);
    setEditPackCategory(pack.category);
    setEditPackTier(pack.tier);
  };

  const handleSavePackEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPack) return;
    if (!editPackTitle.trim()) {
      onNotify('谱包名称不能为空', 'warning');
      return;
    }
    setSavingPackEdit(true);
    try {
      const { pack: updated } = await api.updateContentPack(editingPack.id, {
        title: editPackTitle.trim(),
        category: editPackCategory,
        tier: editPackTier,
      });
      if (activePack?.id === updated.id) {
        setActivePack(updated);
      }
      onNotify(`已更新谱包「${updated.title}」信息`, 'success');
      setEditingPack(null);
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新谱包信息失败', 'error');
    } finally {
      setSavingPackEdit(false);
    }
  };

  const handleTogglePackStatus = async (pack: ContentPack) => {
    const nextStatus: PackStatus = pack.status === 'published' ? 'draft' : 'published';
    if (nextStatus === 'published' && pack.gamesCount === 0) {
      onNotify('当前谱包内尚无棋谱，建议先导入 PGN 后再上线发布', 'warning');
      return;
    }
    try {
      await api.updateContentPackStatus(pack.id, nextStatus);
      onNotify(
        nextStatus === 'published'
          ? `谱包「${pack.title}」已发布上线（版本递增）`
          : `谱包「${pack.title}」已下线转为草稿`,
        'success',
      );
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新谱包发布状态失败', 'error');
    }
  };

  const requestDeletePack = (pack: ContentPack) => {
    setPendingConfirm({
      title: '删除官方精选谱包',
      description: `确认永久删除谱包「${pack.title}」及其包含的 ${pack.gamesCount} 局棋谱吗？`,
      impacts: [
        `唯一标识 ${pack.slug} 将被移除，客户端精选库不再下发该谱包。`,
        '如仅需临时停止对外分发，可选择「下线」转为草稿。',
      ],
      danger: true,
      confirmLabel: '确认删除谱包',
      action: async () => {
        await api.deleteContentPack(pack.id);
        if (activePack?.id === pack.id) setActivePack(null);
        onNotify(`已删除谱包「${pack.title}」`, 'success');
        await loadAll();
        onDataMutated();
      },
    });
  };

  const openPackI18nModal = (pack: ContentPack) => {
    const values = createEmptyLocaleValues(PACK_I18N_FIELDS);
    const statuses: Partial<Record<LocaleCode, LocaleMetaStatus>> = {};
    for (const loc of ALL_LOCALES) {
      const tr = pack.translations?.[loc];
      if (tr) {
        values[loc] = { title: tr.title || '' };
        statuses[loc] = { status: tr.status, isStale: tr.isStale, updatedAt: tr.updatedAt };
      } else if (loc === 'zh-CN') {
        values[loc] = { title: pack.title || '' };
      }
    }
    setEditingPackI18n({ pack, values, statuses });
  };

  // Keep open pack i18n modal synced after remote AI translation / verify reloads
  useEffect(() => {
    if (!editingPackI18n) return;
    const latest = packs.find((p) => p.id === editingPackI18n.pack.id);
    if (!latest) return;
    const changed =
      latest.version !== editingPackI18n.pack.version ||
      JSON.stringify(latest.translations ?? {}) !==
        JSON.stringify(editingPackI18n.pack.translations ?? {});
    if (changed) {
      const values = createEmptyLocaleValues(PACK_I18N_FIELDS);
      const statuses: Partial<Record<LocaleCode, LocaleMetaStatus>> = {};
      for (const loc of ALL_LOCALES) {
        const tr = latest.translations?.[loc];
        if (tr) {
          values[loc] = { title: tr.title || '' };
          statuses[loc] = { status: tr.status, isStale: tr.isStale, updatedAt: tr.updatedAt };
        } else if (loc === 'zh-CN') {
          values[loc] = { title: latest.title || '' };
        }
      }
      setEditingPackI18n({ pack: latest, values, statuses });
    }
  }, [packs, editingPackI18n]);

  // Keep open pack drawer header metadata synced after remote reloads
  useEffect(() => {
    if (!activePack) return;
    const latest = packs.find((p) => p.id === activePack.id);
    if (
      latest &&
      (latest.version !== activePack.version ||
        latest.gamesCount !== activePack.gamesCount ||
        latest.updatedAt !== activePack.updatedAt)
    ) {
      setActivePack(latest);
    }
  }, [packs, activePack]);

  const pendingPackIds = useMemo(
    () =>
      packs
        .filter((p) =>
          TARGET_LOCALES.some((loc) => {
            const tr = p.translations?.[loc];
            return !tr?.title?.trim() || Boolean(tr?.isStale);
          }),
        )
        .map((p) => p.id),
    [packs],
  );

  const pendingPackGameIds = useMemo(
    () =>
      packGames
        .filter((g) =>
          TARGET_LOCALES.some((loc) => {
            const tr = g.translations?.[loc];
            return !tr?.title?.trim() || Boolean(tr?.isStale);
          }),
        )
        .map((g) => g.id),
    [packGames],
  );

  const handleSavePackI18n = async () => {
    if (!editingPackI18n || savingPackI18n) return;
    const translations: Record<string, PackTranslationDto> = {};
    for (const loc of ALL_LOCALES) {
      const rec = editingPackI18n.values[loc];
      if (!rec?.title?.trim()) continue;
      translations[loc] = {
        title: rec.title.trim(),
        subtitle: editingPackI18n.pack.translations?.[loc]?.subtitle || '',
        description: editingPackI18n.pack.translations?.[loc]?.description || '',
        tags: editingPackI18n.pack.translations?.[loc]?.tags || editingPackI18n.pack.tags || [],
        status: loc === 'zh-CN' ? 'verified' : 'reviewed',
      };
    }
    setSavingPackI18n(true);
    try {
      await api.updateContentPack(editingPackI18n.pack.id, { translations });
      onNotify(`已保存谱包「${editingPackI18n.pack.title}」四语言文案`, 'success');
      setEditingPackI18n(null);
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存谱包多语言失败', 'error');
    } finally {
      setSavingPackI18n(false);
    }
  };

  const openPoolI18nModal = (item: PuzzlePoolItem) => {
    const values = createEmptyLocaleValues(PUZZLE_I18N_FIELDS);
    const statuses: Partial<Record<LocaleCode, LocaleMetaStatus>> = {};
    for (const loc of ALL_LOCALES) {
      const tr = item.translations?.[loc];
      if (tr) {
        values[loc] = {
          title: tr.title || '',
          hint: tr.hint || '',
          sourceLabel: tr.sourceLabel || '',
          badge: tr.badge || '',
          stampText: tr.stampText || '',
          eggNote: tr.eggNote || '',
        };
        statuses[loc] = { status: tr.status, isStale: tr.isStale };
      } else if (loc === 'zh-CN') {
        values[loc] = {
          title: item.title || '',
          hint: item.hint || '',
          sourceLabel: item.sourceLabel || '',
          badge: item.badge || '',
          stampText: item.stampText || '',
          eggNote: item.eggNote || '',
        };
      }
    }
    setEditingPoolI18n({ item, values, statuses });
  };

  const handleSavePoolI18n = async () => {
    if (!editingPoolI18n || savingPoolI18n) return;
    const translations: Record<string, PuzzleTranslationDto> = {};
    for (const loc of ALL_LOCALES) {
      const rec = editingPoolI18n.values[loc];
      if (!rec?.title?.trim()) continue;
      translations[loc] = {
        title: rec.title.trim(),
        hint: (rec.hint || '').trim(),
        sourceLabel: (rec.sourceLabel || '').trim(),
        badge: (rec.badge || '').trim() || null,
        stampText: (rec.stampText || '').trim() || null,
        eggNote: (rec.eggNote || '').trim() || null,
        status: loc === 'zh-CN' ? 'verified' : 'reviewed',
      };
    }
    setSavingPoolI18n(true);
    try {
      await api.updatePuzzlePoolItem(editingPoolI18n.item.id, { translations });
      onNotify(`已保存残局「${editingPoolI18n.item.title}」四语言文案`, 'success');
      setEditingPoolI18n(null);
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存残局多语言失败', 'error');
    } finally {
      setSavingPoolI18n(false);
    }
  };

  const openOverrideI18nModal = (item: DailyPuzzleOverride) => {
    const values = createEmptyLocaleValues(PUZZLE_I18N_FIELDS);
    const statuses: Partial<Record<LocaleCode, LocaleMetaStatus>> = {};
    for (const loc of ALL_LOCALES) {
      const tr = item.translations?.[loc];
      if (tr) {
        values[loc] = {
          title: tr.title || '',
          hint: tr.hint || '',
          sourceLabel: tr.sourceLabel || '',
          badge: tr.badge || '',
          stampText: tr.stampText || '',
          eggNote: tr.eggNote || '',
        };
        statuses[loc] = { status: tr.status, isStale: tr.isStale };
      } else if (loc === 'zh-CN') {
        values[loc] = {
          title: item.title || '',
          hint: item.hint || '',
          sourceLabel: item.sourceLabel || '',
          badge: item.badge || '',
          stampText: item.stampText || '',
          eggNote: item.eggNote || '',
        };
      }
    }
    setEditingOverrideI18n({ item, values, statuses });
  };

  const handleSaveOverrideI18n = async () => {
    if (!editingOverrideI18n || savingOverrideI18n) return;
    const item = editingOverrideI18n.item;
    const translations: Record<string, PuzzleTranslationDto> = {};
    for (const loc of ALL_LOCALES) {
      const rec = editingOverrideI18n.values[loc];
      if (!rec?.title?.trim()) continue;
      translations[loc] = {
        title: rec.title.trim(),
        hint: (rec.hint || '').trim(),
        sourceLabel: (rec.sourceLabel || '').trim(),
        badge: (rec.badge || '').trim() || null,
        stampText: (rec.stampText || '').trim() || null,
        eggNote: (rec.eggNote || '').trim() || null,
        status: loc === 'zh-CN' ? 'verified' : 'reviewed',
      };
    }
    const zh = translations['zh-CN'];
    const title = zh?.title ?? item.title;
    const hint = zh?.hint ?? item.hint;
    const sourceLabel = zh?.sourceLabel ?? item.sourceLabel;
    const badge = zh ? zh.badge ?? null : item.badge ?? null;
    const stampText = zh ? zh.stampText ?? null : item.stampText ?? null;
    const eggNote = zh ? zh.eggNote ?? null : item.eggNote ?? null;
    setSavingOverrideI18n(true);
    try {
      await api.upsertDailyPuzzle({
        puzzleDate: item.puzzleDate,
        title,
        category: item.category,
        difficulty: item.difficulty,
        stars: item.stars,
        sourceLabel,
        status: item.status,
        fen: item.fen,
        sideToMove: item.sideToMove,
        solutionIccs: item.solutionIccs,
        hint,
        theme: item.theme ?? null,
        themeScope: item.themeScope ?? 'translated_only',
        badge,
        stampText,
        eggNote,
        translations,
      });
      onNotify(`已保存 ${item.puzzleDate} 插播题四语言文案`, 'success');
      setEditingOverrideI18n(null);
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存插播题多语言失败', 'error');
    } finally {
      setSavingOverrideI18n(false);
    }
  };

  // --- Pack games drawer handlers ---
  const openPackDrawer = async (pack: ContentPack) => {
    setActivePack(pack);
    setPgnImportText('');
    setPgnPreview(null);
    setImportDefaultCategory(pack.category);
    setPackGamesLoading(true);
    try {
      const res = await api.getPackGames(pack.id);
      setPackGames(res.games);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载谱包棋谱失败', 'error');
      setPackGames([]);
    } finally {
      setPackGamesLoading(false);
    }
  };

  const handleChangeGameCategory = async (game: ContentPackGame, category: PackGameCategory) => {
    if (!activePack || updatingGameId === game.id) return;
    setUpdatingGameId(game.id);
    try {
      await api.patchPackGame(activePack.id, game.id, { category });
      setPackGames((prev) => prev.map((g) => (g.id === game.id ? { ...g, category } : g)));
      onNotify(`已将「${game.title}」调整为${PACK_GAME_CATEGORY_LABELS[category]}`, 'success');
      await loadAll();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新棋谱分类失败', 'error');
    } finally {
      setUpdatingGameId(null);
    }
  };

  const handlePgnFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPgnImportText(String(reader.result || ''));
      setPgnPreview(null);
      onNotify(`已载入 PGN 文件 ${file.name}`, 'info');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handlePreviewPackGames = async () => {
    if (!activePack) return;
    if (!pgnImportText.trim()) {
      onNotify('请先粘贴或上传 PGN 棋谱文本', 'warning');
      return;
    }
    setPreviewingPgn(true);
    try {
      const res = await api.previewPackGames(activePack.id, {
        pgnText: pgnImportText,
        defaultCategory: importDefaultCategory,
      });
      setPgnPreview(res);
      onNotify(
        `预检完成：共 ${res.total} 局，可导入 ${res.validCount} 局，重复 ${res.duplicateCount} 局，异常 ${res.invalidCount} 局`,
        res.invalidCount > 0 ? 'warning' : 'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '服务端预检失败', 'error');
    } finally {
      setPreviewingPgn(false);
    }
  };

  const handleImportPackGames = async () => {
    if (!activePack) return;
    if (!pgnImportText.trim()) {
      onNotify('请先粘贴或上传 PGN 棋谱文本', 'warning');
      return;
    }
    setImportingPgn(true);
    try {
      const res = await api.importPackGames(activePack.id, {
        pgnText: pgnImportText,
        defaultCategory: importDefaultCategory,
      });
      onNotify(
        `导入完成：新增 ${res.importedCount} 局，去重跳过 ${res.skippedDuplicateCount} 局，谱包共 ${res.totalGamesCount} 局`,
        res.importedCount > 0 ? 'success' : 'info',
      );
      setPgnImportText('');
      setPgnPreview(null);
      const [gamesRes] = await Promise.all([api.getPackGames(activePack.id), loadAll()]);
      setPackGames(gamesRes.games);
      setActivePack((prev) =>
        prev
          ? {
              ...prev,
              gamesCount: res.totalGamesCount,
              version: res.importedCount > 0 ? prev.version + 1 : prev.version,
            }
          : null,
      );
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批量导入 PGN 失败', 'error');
    } finally {
      setImportingPgn(false);
    }
  };

  const requestDeletePackGame = (game: ContentPackGame) => {
    if (!activePack) return;
    const packId = activePack.id;
    setPendingConfirm({
      title: '移除谱包内棋谱',
      description: `确认从「${activePack.title}」中移除棋谱「${game.title}」吗？`,
      impacts: ['移除后谱包版本号将递增，客户端增量拉取时会同步更新。'],
      danger: true,
      confirmLabel: '确认移除',
      action: async () => {
        await api.deletePackGame(packId, game.id);
        onNotify(`已移除棋谱「${game.title}」`, 'success');
        const [gamesRes] = await Promise.all([api.getPackGames(packId), loadAll()]);
        setPackGames(gamesRes.games);
        setActivePack((prev) =>
          prev
            ? { ...prev, gamesCount: gamesRes.games.length, version: prev.version + 1 }
            : null,
        );
        onDataMutated();
      },
    });
  };

  const hitBadgeMeta = useMemo(() => {
    if (activeResolution.hitSource === 'override') {
      return {
        label: '优先级 1 · 节日插播覆盖',
        toneClass: 'text-[var(--xq-amber)] bg-[var(--xq-amber-soft)] border-[var(--xq-amber)]/30',
      };
    }
    if (activeResolution.hitSource === 'pool_rotation') {
      return {
        label: `优先级 2 · 题库池轮播 · 槽位 #${(activeResolution.poolSlotIndex ?? 0) + 1}/${activeResolution.enabledPoolSize}`,
        toneClass: 'text-[var(--xq-jade)] bg-[var(--xq-jade-soft)] border-[var(--xq-jade)]/30',
      };
    }
    return {
      label: '默认兜底',
      toneClass:
        'text-[var(--xq-text-muted)] bg-[var(--xq-bg-elevated)] border-[var(--xq-border-strong)]',
    };
  }, [activeResolution]);

  return (
    <div className="space-y-5">
      {/* Top segmented workbench switcher & inline summary counts */}
      {mode !== 'packs' && (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--xq-border)] pb-3.5">
        <div
          role="tablist"
          aria-label="内容与谱包发布子视图"
          className="inline-flex w-full sm:w-auto rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-1"
        >
          {(
            [
              {
                key: 'pool',
                label: '轮播题库池',
                count: `${enabledPoolCount}/${poolItems.length}`,
                icon: Layers,
              },
              {
                key: 'overrides',
                label: '节日插播',
                count: String(publishedOverridesCount),
                icon: Calendar,
              },
              ...(mode === 'daily'
                ? []
                : [
                    {
                      key: 'packs' as const,
                      label: '官方谱包',
                      count: `${publishedPacksCount}/${packs.length}`,
                      icon: BookOpen,
                    },
                  ]),
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subView === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubView(tab.key)}
                className={`flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap min-h-[40px] md:min-h-[34px] ${
                  active
                    ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)]'
                    : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
                <span
                  className={`font-mono-num text-[11px] ${
                    active ? 'opacity-85' : 'text-[var(--xq-text-muted)]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--xq-text-muted)]">
          <span>
            基准时区 <span className="font-mono-num text-[var(--xq-text-secondary)]">UTC+8</span>
          </span>
          <span>
            今日 <span className="font-mono-num text-[var(--xq-text-secondary)]">{todayIso}</span>
          </span>
          <span>
            轮播容量{' '}
            <span className="font-mono-num text-[var(--xq-text-primary)] font-medium">
              {enabledPoolCount} 天不重样
            </span>
          </span>
        </div>
      </div>
      )}

      {/* Error banner */}
      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-4 py-3 text-[13px] text-[var(--xq-crimson)]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="min-h-[36px] rounded-md border border-[var(--xq-crimson)]/40 px-3 py-1 text-[12px] font-medium hover:bg-[var(--xq-crimson)]/10 whitespace-nowrap shrink-0"
          >
            重新加载
          </button>
        </div>
      )}

      {/* ==================== TAB 1: PUZZLE POOL & 2-TIER SCHEDULE ==================== */}
      {subView === 'pool' && (
        <div className="space-y-5">
          {/* 2-Tier Hit Simulator + 7-Day Rolling Schedule Strip */}
          <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[var(--xq-border)] px-4 py-3.5 sm:px-5">
              <h3 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
                每日一局 · 排期预览
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={previewDate}
                  onChange={(e) => e.target.value && setPreviewDate(e.target.value)}
                  aria-label="选择校验日期"
                  className="font-mono-num min-h-[40px] md:min-h-[34px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setPreviewDate(todayIso)}
                  className={`min-h-[40px] md:min-h-[34px] rounded-lg border px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    previewDate === todayIso
                      ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                      : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
                  }`}
                >
                  今天
                </button>
                {publishedOverrideChips.map((ov) => (
                  <button
                    key={ov.id}
                    type="button"
                    onClick={() => setPreviewDate(ov.puzzleDate)}
                    className={`font-mono-num min-h-[40px] md:min-h-[34px] rounded-lg border px-2.5 text-[12px] transition-colors whitespace-nowrap shrink-0 ${
                      previewDate === ov.puzzleDate
                        ? 'border-[var(--xq-amber)] bg-[var(--xq-amber-soft)] text-[var(--xq-amber)] font-medium'
                        : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-amber)]/60'
                    }`}
                  >
                    特辑 {ov.puzzleDate.slice(5)}
                  </button>
                ))}
              </div>
            </div>

            {/* 7-day rolling strip */}
            <div className="grid grid-cols-7 divide-x divide-[var(--xq-border)] border-b border-[var(--xq-border)] overflow-x-auto">
              {sevenDaySchedule.map(({ date, offset, res }) => {
                const selected = previewDate === date;
                const shortSource =
                  res.hitSource === 'override'
                    ? '特辑'
                    : res.hitSource === 'pool_rotation'
                      ? `#${(res.poolSlotIndex ?? 0) + 1}`
                      : '兜底';
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setPreviewDate(date)}
                    className={`min-w-[82px] px-2.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'bg-[var(--xq-accent-soft)]'
                        : 'bg-[var(--xq-bg-surface)] hover:bg-[var(--xq-bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-mono-num text-[11px] ${
                          selected
                            ? 'font-semibold text-[var(--xq-accent)]'
                            : 'text-[var(--xq-text-muted)]'
                        }`}
                      >
                        {offset === 0 ? '今日' : date.slice(5)}
                      </span>
                      <span
                        className={`font-mono-num text-[10px] font-medium ${
                          res.hitSource === 'override'
                            ? 'text-[var(--xq-amber)]'
                            : res.hitSource === 'pool_rotation'
                              ? 'text-[var(--xq-jade)]'
                              : 'text-[var(--xq-text-muted)]'
                        }`}
                      >
                        {shortSource}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[12px] font-medium text-[var(--xq-text-primary)]">
                      {res.puzzle.title}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Selected day hit detail row */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 py-3.5 sm:px-5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${hitBadgeMeta.toneClass}`}
                  >
                    {previewLoading ? '实时接口核验中…' : hitBadgeMeta.label}
                  </span>
                  <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                    {activeResolution.date}
                  </span>
                  <span className="text-[12px] text-[var(--xq-text-muted)]">
                    · {PUZZLE_CATEGORY_LABEL[activeResolution.puzzle.category]} ·{' '}
                    {activeResolution.puzzle.difficulty} {activeResolution.puzzle.stars}星
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="text-[15px] font-semibold text-[var(--xq-text-primary)]">
                    {activeResolution.puzzle.title}
                  </span>
                  <span className="font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
                    正解：{activeResolution.puzzle.solutionIccs.join(' → ')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setBoardPreview({
                      title: `${activeResolution.date} · ${activeResolution.puzzle.title}`,
                      subtitle: `${hitBadgeMeta.label} · ${activeResolution.puzzle.sourceLabel}`,
                      hint: activeResolution.puzzle.hint,
                      fen: activeResolution.puzzle.fen,
                      moves: activeResolution.puzzle.solutionIccs,
                    })
                  }
                  className="inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Eye className="h-3.5 w-3.5" />
                  盘面推演
                </button>
                <button
                  type="button"
                  onClick={() => handleJumpToOverrideForDate(activeResolution.date)}
                  className="inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3 py-1.5 text-[12px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all whitespace-nowrap shrink-0"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  此日插播特辑
                </button>
              </div>
            </div>
          </section>

          {/* Pool list & collapsible JSON importer */}
          <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
            {/* Toolbar */}
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-[var(--xq-border)] px-4 py-3.5 sm:px-5">
              <div className="flex flex-1 flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--xq-text-muted)]" />
                  <input
                    type="text"
                    value={poolQuery}
                    onChange={(e) => setPoolQuery(e.target.value)}
                    placeholder="搜索题目名称、来源、ICCS 走法..."
                    className="min-h-[42px] md:min-h-[36px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-3 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>

                <div className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 self-start">
                  {(
                    [
                      { key: 'all', label: `全部 ${poolItems.length}` },
                      { key: 'enabled', label: `轮播中 ${enabledPoolCount}` },
                      {
                        key: 'disabled',
                        label: `已暂停 ${poolItems.length - enabledPoolCount}`,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setPoolStatusFilter(f.key)}
                      className={`font-mono-num min-h-[36px] md:min-h-[30px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                        poolStatusFilter === f.key
                          ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] shadow-xs'
                          : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportPoolJson}
                  disabled={filteredPool.length === 0}
                  className="inline-flex min-h-[44px] md:min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Download className="h-4 w-4" />
                  导出 JSON
                </button>
                <button
                  type="button"
                  onClick={() => setShowPoolImporter((v) => !v)}
                  className="inline-flex min-h-[44px] md:min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 py-2 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all whitespace-nowrap"
                >
                  <FileJson className="h-4 w-4" />
                  批量导入题库 JSON
                  {showPoolImporter ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Collapsible JSON batch importer */}
            {showPoolImporter && (
              <div className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/70 px-4 py-4 sm:px-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] text-[var(--xq-text-secondary)]">
                    支持批量导入题库 JSON，重复题目将自动跳过。
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPoolJsonText(SAMPLE_POOL_JSON)}
                      className="min-h-[36px] rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] whitespace-nowrap"
                    >
                      填入示例 JSON
                    </button>
                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] whitespace-nowrap">
                      <FileUp className="h-3.5 w-3.5" />
                      选择 .json 文件
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handlePoolJsonFile}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                <textarea
                  rows={6}
                  value={poolJsonText}
                  onChange={(e) => setPoolJsonText(e.target.value)}
                  placeholder='[{"title":"双车错杀","category":"tactics","difficulty":"基础","stars":2,"fen":"...","sideToMove":"red","solutionIccs":["c6c9"],"hint":"..."}]'
                  className="font-mono-num w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-3 text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                />

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPoolImporter(false)}
                    className="min-h-[40px] md:min-h-[36px] rounded-lg border border-[var(--xq-border-strong)] px-3.5 text-[13px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] whitespace-nowrap"
                  >
                    收起
                  </button>
                  <button
                    type="button"
                    onClick={handleImportPool}
                    disabled={importingPool}
                    className="inline-flex min-h-[40px] md:min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {importingPool ? '导入校验中...' : '校验并导入题库池'}
                  </button>
                </div>
              </div>
            )}

            {/* Loading skeletons */}
            {loading ? (
              <div className="divide-y divide-[var(--xq-border)] p-4 sm:p-5 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-12 rounded-lg bg-[var(--xq-bg-elevated)]/70 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredPool.length === 0 ? (
              <div className="px-4 py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
                {poolItems.length === 0
                  ? '云端轮播题库池为空，请点击上方「批量导入题库 JSON」入库。'
                  : '未匹配到符合当前搜索或筛选条件的题库记录。'}
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60 text-[12px] font-medium text-[var(--xq-text-muted)]">
                        <th className="py-2.5 pl-5 pr-3">题目名称 / 来源</th>
                        <th className="px-3 py-2.5">分类与难度</th>
                        <th className="px-3 py-2.5">正解序列 (ICCS)</th>
                        <th className="px-3 py-2.5">轮播状态</th>
                        <th className="py-2.5 pl-3 pr-5 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--xq-border)] text-[13px]">
                      {pagedPool.map((item) => (
                        <tr
                          key={item.id}
                          className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors"
                        >
                          <td className="py-3 pl-5 pr-3 max-w-[280px]">
                            <div className="font-medium text-[var(--xq-text-primary)] truncate">
                              {item.title}
                            </div>
                            <div className="text-[12px] text-[var(--xq-text-muted)] truncate mt-0.5">
                              {item.sourceLabel}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="text-[var(--xq-text-primary)]">
                              {PUZZLE_CATEGORY_LABEL[item.category]}
                            </span>
                            <span className="ml-2 font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                              {item.difficulty} · {item.stars}星
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span className="font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
                              {item.solutionIccs.join(' → ')}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={
                                item.enabled
                                  ? 'text-[var(--xq-jade)] font-medium'
                                  : 'text-[var(--xq-text-muted)]'
                              }
                            >
                              {item.enabled ? '轮播中' : '已暂停'}
                            </span>
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setBoardPreview({
                                    title: item.title,
                                    subtitle: `${PUZZLE_CATEGORY_LABEL[item.category]} · ${item.difficulty} ${item.stars}星 · ${item.sourceLabel}`,
                                    hint: item.hint,
                                    fen: item.fen,
                                    moves: item.solutionIccs,
                                  })
                                }
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors whitespace-nowrap"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                推演
                              </button>
                              <button
                                type="button"
                                onClick={() => openPoolI18nModal(item)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors whitespace-nowrap"
                              >
                                <Languages className="h-3.5 w-3.5" />
                                多语言
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTogglePoolItem(item)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] hover:border-[var(--xq-border-strong)] transition-colors whitespace-nowrap"
                              >
                                {item.enabled ? (
                                  <>
                                    <Pause className="h-3.5 w-3.5" />
                                    暂停
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3.5 w-3.5" />
                                    启用
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeletePoolItem(item)}
                                aria-label={`删除题目 ${item.title}`}
                                className="inline-flex min-h-[32px] items-center justify-center rounded-md border border-[var(--xq-border)] px-2 text-[var(--xq-text-muted)] hover:border-[var(--xq-crimson)]/50 hover:text-[var(--xq-crimson)] transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-[var(--xq-border)]">
                  {pagedPool.map((item) => (
                    <div key={item.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
                            {item.title}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
                            {PUZZLE_CATEGORY_LABEL[item.category]} · {item.difficulty} {item.stars}星 ·{' '}
                            {item.sourceLabel}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-[12px] font-medium ${
                            item.enabled ? 'text-[var(--xq-jade)]' : 'text-[var(--xq-text-muted)]'
                          }`}
                        >
                          {item.enabled ? '轮播中' : '已暂停'}
                        </span>
                      </div>
                      <div className="font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
                        正解：{item.solutionIccs.join(' → ')}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setBoardPreview({
                              title: item.title,
                              subtitle: `${PUZZLE_CATEGORY_LABEL[item.category]} · ${item.difficulty} ${item.stars}星`,
                              hint: item.hint,
                              fen: item.fen,
                              moves: item.solutionIccs,
                            })
                          }
                          className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[13px] font-medium text-[var(--xq-text-primary)] whitespace-nowrap"
                        >
                          <Eye className="h-4 w-4" />
                          推演
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePoolItem(item)}
                          className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border)] px-3 text-[13px] font-medium text-[var(--xq-text-secondary)] whitespace-nowrap"
                        >
                          {item.enabled ? '暂停轮播' : '恢复轮播'}
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeletePoolItem(item)}
                          aria-label={`删除题目 ${item.title}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--xq-border)] text-[var(--xq-crimson)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pool pagination bar */}
                {filteredPool.length > POOL_PAGE_SIZE && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/50 px-4 py-3 sm:px-5 text-[12px] text-[var(--xq-text-muted)]">
                    <span className="font-mono-num">
                      共 {filteredPool.length} 道 · 第 {safePoolPage} / {poolTotalPages} 页
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safePoolPage <= 1}
                        onClick={() => setPoolPage((p) => Math.max(1, p - 1))}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        上一页
                      </button>
                      <button
                        type="button"
                        disabled={safePoolPage >= poolTotalPages}
                        onClick={() => setPoolPage((p) => Math.min(poolTotalPages, p + 1))}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors"
                      >
                        下一页
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 2: HOLIDAY OVERRIDES ==================== */}
      {subView === 'overrides' && (
        <div className="space-y-5">
          {/* Override Upsert Form */}
          <section
            ref={overrideFormRef}
            className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--xq-border)] px-4 py-3.5 sm:px-5">
              <h3 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
                录入 / 更新节日插播题
              </h3>
              <button
                type="button"
                onClick={handleCopyResolvedToOverrideForm}
                className="inline-flex min-h-[40px] md:min-h-[34px] items-center gap-1.5 self-start sm:self-auto rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors whitespace-nowrap shrink-0"
              >
                <Copy className="h-3.5 w-3.5" />
                复制当日轮播题为模板
              </button>
            </div>

            <form onSubmit={handleUpsertOverride} className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label
                    htmlFor="override-date"
                    className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                  >
                    覆盖日期 (UTC+8)
                  </label>
                  <input
                    id="override-date"
                    type="date"
                    value={dpDate}
                    onChange={(e) => setDpDate(e.target.value)}
                    required
                    className="font-mono-num min-h-[42px] md:min-h-[38px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[13px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="override-title"
                    className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                  >
                    题目名称
                  </label>
                  <input
                    id="override-title"
                    type="text"
                    value={dpTitle}
                    onChange={(e) => setDpTitle(e.target.value)}
                    placeholder="如：国庆特辑 · 七星聚会变例"
                    required
                    className="min-h-[42px] md:min-h-[38px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5">
                    发布状态
                  </label>
                  <SelectDropdown
                    value={dpStatus}
                    options={OVERRIDE_STATUS_OPTIONS}
                    onChange={setDpStatus}
                    ariaLabel="选择插播题发布状态"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5">
                    题目分类
                  </label>
                  <SelectDropdown
                    value={dpCategory}
                    options={PUZZLE_CATEGORY_OPTIONS}
                    onChange={setDpCategory}
                    ariaLabel="选择题目分类"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5">
                    难度级别
                  </label>
                  <SelectDropdown
                    value={dpDifficulty}
                    options={PUZZLE_DIFFICULTY_OPTIONS}
                    onChange={setDpDifficulty}
                    ariaLabel="选择难度级别"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5">
                    星级评定
                  </label>
                  <SelectDropdown
                    value={dpStars}
                    options={PUZZLE_STAR_OPTIONS}
                    onChange={setDpStars}
                    ariaLabel="选择难度星级"
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5">
                    先手方
                  </label>
                  <SelectDropdown
                    value={dpSideToMove}
                    options={PUZZLE_SIDE_OPTIONS}
                    onChange={setDpSideToMove}
                    ariaLabel="选择先手方"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="override-fen"
                    className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                  >
                    初始局面 FEN（9×10 标准象棋盘面）
                  </label>
                  <input
                    id="override-fen"
                    type="text"
                    value={dpFen}
                    onChange={(e) => setDpFen(e.target.value)}
                    required
                    className="font-mono-num min-h-[42px] md:min-h-[38px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="override-iccs"
                    className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                  >
                    正解 ICCS 走法（逗号或空格分隔）
                  </label>
                  <input
                    id="override-iccs"
                    type="text"
                    value={dpSolutionRaw}
                    onChange={(e) => setDpSolutionRaw(e.target.value)}
                    placeholder="c6c9, e9d9, d1d9"
                    required
                    className="font-mono-num min-h-[42px] md:min-h-[38px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                <div>
                  <label
                    htmlFor="override-source"
                    className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                  >
                    出处 / 专题标签
                  </label>
                  <input
                    id="override-source"
                    type="text"
                    value={dpSourceLabel}
                    onChange={(e) => setDpSourceLabel(e.target.value)}
                    placeholder="如：国庆特辑"
                    className="min-h-[42px] md:min-h-[38px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[13px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="override-hint"
                    className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1.5"
                  >
                    解题思路提示（选填）
                  </label>
                  <input
                    id="override-hint"
                    type="text"
                    value={dpHint}
                    onChange={(e) => setDpHint(e.target.value)}
                    placeholder="如：先弃车引离底士，再以重炮或卧槽马绝杀。"
                    className="min-h-[42px] md:min-h-[38px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[13px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>
              </div>

              <DailyPuzzleFestivalFields
                theme={dpTheme}
                themeScope={dpThemeScope}
                badge={dpBadge}
                stampText={dpStampText}
                eggNote={dpEggNote}
                onThemeChange={setDpTheme}
                onThemeScopeChange={setDpThemeScope}
                onBadgeChange={setDpBadge}
                onStampTextChange={setDpStampText}
                onEggNoteChange={setDpEggNote}
              />

              {/* Inline FEN & move validation feedback + actions */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[var(--xq-border)] pt-3.5">
                <div className="flex items-center gap-2 text-[12px]">
                  {overrideFenCheck.valid ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--xq-jade)]" />
                      <span className="text-[var(--xq-jade)]">
                        FEN 与正解序列校验通过（共{' '}
                        <span className="font-mono-num font-semibold">
                          {overrideFenCheck.stepsCount}
                        </span>{' '}
                        步可推演）
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-4 w-4 shrink-0 text-[var(--xq-crimson)]" />
                      <span className="text-[var(--xq-crimson)]">
                        {overrideFenCheck.error || '局面格式异常'}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!overrideFenCheck.valid}
                    onClick={() =>
                      setBoardPreview({
                        title: dpTitle.trim() || `${dpDate} 节日插播预览`,
                        subtitle: `${dpDate} · ${PUZZLE_CATEGORY_LABEL[dpCategory]} · ${dpDifficulty}`,
                        hint: dpHint.trim(),
                        fen: dpFen.trim(),
                        moves: parsedOverrideSolution,
                      })
                    }
                    className="inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3.5 text-[13px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-45 whitespace-nowrap"
                  >
                    <Eye className="h-4 w-4" />
                    预演盘面
                  </button>
                  <button
                    type="submit"
                    disabled={savingOverride || !overrideFenCheck.valid}
                    className="inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-45 whitespace-nowrap"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    {savingOverride ? '保存中...' : '保存节日插播覆盖'}
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Overrides List */}
          <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--xq-border)] px-4 py-3 sm:px-5">
              <h3 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
                已配置节日 / 赛事覆盖列表
              </h3>
              <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                共 {overrides.length} 条
              </span>
            </div>

            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2].map((n) => (
                  <div key={n} className="h-12 rounded-lg bg-[var(--xq-bg-elevated)]/70 animate-pulse" />
                ))}
              </div>
            ) : overrides.length === 0 ? (
              <div className="px-4 py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
                当前未配置任何节日插播覆盖题，系统全天候由云端轮播题库池自动排期。
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60 text-[12px] font-medium text-[var(--xq-text-muted)]">
                        <th className="py-2.5 pl-5 pr-3">覆盖日期</th>
                        <th className="px-3 py-2.5">题目名称 / 标签</th>
                        <th className="px-3 py-2.5">正解序列</th>
                        <th className="px-3 py-2.5">状态</th>
                        <th className="py-2.5 pl-3 pr-5 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--xq-border)] text-[13px]">
                      {overrides.map((rec) => (
                        <tr
                          key={rec.id}
                          className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors"
                        >
                          <td className="font-mono-num py-3 pl-5 pr-3 font-medium text-[var(--xq-text-primary)] whitespace-nowrap">
                            {rec.puzzleDate}
                          </td>
                          <td className="px-3 py-3 max-w-[280px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-medium text-[var(--xq-text-primary)] truncate">
                                {rec.title}
                              </span>
                              {rec.theme && (
                                <span className="shrink-0 rounded bg-[var(--xq-amber)]/15 px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--xq-amber)]">
                                  {DAILY_THEME_LABEL[rec.theme] || rec.theme}
                                </span>
                              )}
                              {rec.badge && (
                                <span className="shrink-0 rounded border border-[var(--xq-border)] px-1.5 py-0.5 text-[10.5px] text-[var(--xq-text-secondary)]">
                                  {rec.badge}
                                </span>
                              )}
                            </div>
                            <div className="text-[12px] text-[var(--xq-text-muted)] truncate mt-0.5">
                              {PUZZLE_CATEGORY_LABEL[rec.category]} · {rec.difficulty} {rec.stars}星 ·{' '}
                              {rec.sourceLabel}
                            </div>
                          </td>
                          <td className="font-mono-num px-3 py-3 text-[12px] text-[var(--xq-text-secondary)]">
                            {rec.solutionIccs.join(' → ')}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={
                                rec.status === 'published'
                                  ? 'text-[var(--xq-amber)] font-medium'
                                  : 'text-[var(--xq-text-muted)]'
                              }
                            >
                              {rec.status === 'published' ? '已发布覆盖' : '草稿'}
                            </span>
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setBoardPreview({
                                    title: `${rec.puzzleDate} · ${rec.title}`,
                                    subtitle: `${rec.sourceLabel} · ${rec.difficulty} ${rec.stars}星`,
                                    hint: rec.hint,
                                    fen: rec.fen,
                                    moves: rec.solutionIccs,
                                  })
                                }
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] whitespace-nowrap"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                推演
                              </button>
                              <button
                                type="button"
                                onClick={() => openOverrideI18nModal(rec)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] whitespace-nowrap"
                              >
                                <Languages className="h-3.5 w-3.5" />
                                多语言
                              </button>
                              <button
                                type="button"
                                onClick={() => fillOverrideFormFromRecord(rec)}
                                className="inline-flex min-h-[32px] items-center rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] whitespace-nowrap"
                              >
                                编辑
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteOverride(rec)}
                                aria-label={`删除 ${rec.puzzleDate} 插播题`}
                                className="inline-flex min-h-[32px] items-center justify-center rounded-md border border-[var(--xq-border)] px-2 text-[var(--xq-text-muted)] hover:border-[var(--xq-crimson)]/50 hover:text-[var(--xq-crimson)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-[var(--xq-border)]">
                  {overrides.map((rec) => (
                    <div key={rec.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono-num text-[12px] font-semibold text-[var(--xq-amber)]">
                            {rec.puzzleDate}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
                              {rec.title}
                            </span>
                            {rec.theme && (
                              <span className="rounded bg-[var(--xq-amber)]/15 px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--xq-amber)]">
                                {DAILY_THEME_LABEL[rec.theme] || rec.theme}
                              </span>
                            )}
                            {rec.badge && (
                              <span className="rounded border border-[var(--xq-border)] px-1.5 py-0.5 text-[10.5px] text-[var(--xq-text-secondary)]">
                                {rec.badge}
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[var(--xq-text-muted)] mt-0.5">
                            {PUZZLE_CATEGORY_LABEL[rec.category]} · {rec.difficulty} {rec.stars}星
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-[12px] font-medium ${
                            rec.status === 'published'
                              ? 'text-[var(--xq-amber)]'
                              : 'text-[var(--xq-text-muted)]'
                          }`}
                        >
                          {rec.status === 'published' ? '已发布覆盖' : '草稿'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setBoardPreview({
                              title: `${rec.puzzleDate} · ${rec.title}`,
                              subtitle: rec.sourceLabel,
                              hint: rec.hint,
                              fen: rec.fen,
                              moves: rec.solutionIccs,
                            })
                          }
                          className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[13px] font-medium text-[var(--xq-text-primary)] whitespace-nowrap"
                        >
                          <Eye className="h-4 w-4" />
                          推演
                        </button>
                        <button
                          type="button"
                          onClick={() => openOverrideI18nModal(rec)}
                          className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--xq-border)] text-[13px] font-medium text-[var(--xq-text-secondary)] whitespace-nowrap"
                        >
                          <Languages className="h-4 w-4" />
                          多语言
                        </button>
                        <button
                          type="button"
                          onClick={() => fillOverrideFormFromRecord(rec)}
                          className="flex-1 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--xq-border)] text-[13px] font-medium text-[var(--xq-text-secondary)] whitespace-nowrap"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteOverride(rec)}
                          aria-label={`删除 ${rec.puzzleDate} 插播题`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--xq-border)] text-[var(--xq-crimson)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 3: OFFICIAL CONTENT PACKS ==================== */}
      {subView === 'packs' && (
        <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-[var(--xq-border)] px-4 py-3.5 sm:px-5">
            <div className="flex flex-1 flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--xq-text-muted)]" />
                <input
                  type="text"
                  value={packQuery}
                  onChange={(e) => setPackQuery(e.target.value)}
                  placeholder="搜索谱包名称或标识..."
                  className="min-h-[42px] md:min-h-[36px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-3 text-[13px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                />
              </div>

              <div className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 self-start">
                {(
                  [
                    { key: 'all', label: '全部权限' },
                    { key: 'free', label: '免费' },
                    { key: 'member', label: '会员专享' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setPackTierFilter(f.key)}
                    className={`min-h-[36px] md:min-h-[30px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                      packTierFilter === f.key
                        ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] shadow-xs'
                        : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {packs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchTranslateMode('packs')}
                  className="inline-flex min-h-[44px] md:min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-violet-500/45 bg-violet-500/15 px-3 py-2 text-[13px] font-medium text-violet-200 hover:bg-violet-500/25 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Languages className="h-4 w-4" />
                  AI 批量补全三语
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPackCreator((v) => !v)}
                className="inline-flex min-h-[44px] md:min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3.5 py-2 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                新建精选谱包
              </button>
            </div>
          </div>

          {/* Collapsible pack creation form */}
          {showPackCreator && (
            <form
              onSubmit={handleCreatePack}
              className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/70 px-4 py-4 sm:px-5 space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="pack-title"
                    className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1"
                  >
                    谱包名称
                  </label>
                  <input
                    id="pack-title"
                    type="text"
                    value={packTitle}
                    onChange={(e) => setPackTitle(e.target.value)}
                    placeholder="如：橘中秘全本精注、2025 象甲名局"
                    required
                    className="min-h-[42px] md:min-h-[38px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 text-[13px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1">
                    分类
                  </label>
                  <SelectDropdown
                    value={packCategory}
                    options={PACK_CATEGORY_OPTIONS}
                    onChange={setPackCategory}
                    ariaLabel="选择谱包分类"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[var(--xq-text-secondary)] mb-1">
                    访问权限
                  </label>
                  <SelectDropdown
                    value={packTier}
                    options={PACK_TIER_OPTIONS}
                    onChange={setPackTier}
                    ariaLabel="选择谱包访问权限"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPackCreator(false)}
                  className="min-h-[40px] md:min-h-[36px] rounded-lg border border-[var(--xq-border-strong)] px-3.5 text-[13px] text-[var(--xq-text-secondary)] whitespace-nowrap"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={creatingPack}
                  className="min-h-[40px] md:min-h-[36px] rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
                >
                  {creatingPack ? '创建中...' : '创建草稿谱包'}
                </button>
              </div>
            </form>
          )}

          {/* Packs Table / Cards */}
          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 rounded-lg bg-[var(--xq-bg-elevated)]/70 animate-pulse" />
              ))}
            </div>
          ) : filteredPacks.length === 0 ? (
            <div className="px-4 py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
              {packs.length === 0
                ? '暂无官方精选谱包，请点击「新建精选谱包」开始整理棋谱库。'
                : '未匹配到符合当前搜索或权限筛选条件的谱包。'}
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60 text-[12px] font-medium text-[var(--xq-text-muted)]">
                      <th className="py-2.5 pl-5 pr-3">谱包名称 / slug</th>
                      <th className="px-3 py-2.5">分类与权限</th>
                      <th className="px-3 py-2.5">棋谱数 / 版本</th>
                      <th className="px-3 py-2.5">发布状态</th>
                      <th className="px-3 py-2.5">最近更新</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--xq-border)] text-[13px]">
                    {filteredPacks.map((pack) => {
                      const st = formatPackStatus(pack.status);
                      return (
                        <tr
                          key={pack.id}
                          className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors"
                        >
                          <td className="py-3 pl-5 pr-3 max-w-[280px]">
                            <div className="font-medium text-[var(--xq-text-primary)] truncate">
                              {pack.title}
                            </div>
                            <div className="font-mono-num text-[12px] text-[var(--xq-text-muted)] truncate mt-0.5">
                              {pack.slug}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {TARGET_LOCALES.map((loc) => {
                                const tr = pack.translations?.[loc];
                                const badge = getTranslationBadge(loc, Boolean(tr?.title?.trim()), {
                                  status: tr?.status,
                                  isStale: tr?.isStale,
                                  updatedAt: tr?.updatedAt,
                                });
                                return (
                                  <span
                                    key={loc}
                                    title={`${LOCALE_LABELS[loc].full}: ${badge.label}${
                                      tr?.updatedAt ? ` · ${formatDateTime(tr.updatedAt)}` : ''
                                    }`}
                                    className={`inline-flex items-center rounded border px-1 py-0 text-[10px] leading-4 ${badge.className}`}
                                  >
                                    {LOCALE_LABELS[loc].short}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="text-[var(--xq-text-primary)]">
                              {PACK_CATEGORY_LABEL[pack.category]}
                            </span>
                            <span
                              className={`ml-2 text-[12px] font-medium ${
                                pack.tier === 'member'
                                  ? 'text-[var(--xq-amber)]'
                                  : 'text-[var(--xq-jade)]'
                              }`}
                            >
                              {pack.tier === 'member' ? '会员专享' : '免费'}
                            </span>
                          </td>
                          <td className="font-mono-num px-3 py-3 whitespace-nowrap text-[var(--xq-text-primary)]">
                            {pack.gamesCount} 局
                            <span className="ml-2 text-[12px] text-[var(--xq-text-muted)]">
                              v{pack.version}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className={st.toneClass}>{st.label}</span>
                          </td>
                          <td className="font-mono-num px-3 py-3 whitespace-nowrap text-[12px] text-[var(--xq-text-muted)]">
                            {formatDateShort(pack.updatedAt)}
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openPackI18nModal(pack)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors whitespace-nowrap"
                              >
                                <Languages className="h-3.5 w-3.5" />
                                多语言
                              </button>
                              <button
                                type="button"
                                onClick={() => openPackDrawer(pack)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors whitespace-nowrap"
                              >
                                <BookOpen className="h-3.5 w-3.5" />
                                管理棋谱
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditPackModal(pack)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] hover:border-[var(--xq-border-strong)] transition-colors whitespace-nowrap"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                编辑
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTogglePackStatus(pack)}
                                className="inline-flex min-h-[32px] items-center rounded-md border border-[var(--xq-border)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] whitespace-nowrap"
                              >
                                {pack.status === 'published' ? '下线' : '发布'}
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeletePack(pack)}
                                aria-label={`删除谱包 ${pack.title}`}
                                className="inline-flex min-h-[32px] items-center justify-center rounded-md border border-[var(--xq-border)] px-2 text-[var(--xq-text-muted)] hover:border-[var(--xq-crimson)]/50 hover:text-[var(--xq-crimson)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-[var(--xq-border)]">
                {filteredPacks.map((pack) => {
                  const st = formatPackStatus(pack.status);
                  return (
                    <div key={pack.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
                            {pack.title}
                          </div>
                          <div className="font-mono-num mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
                            {pack.slug} · {PACK_CATEGORY_LABEL[pack.category]} ·{' '}
                            {pack.tier === 'member' ? '会员专享' : '免费'}
                          </div>
                        </div>
                        <span className={`shrink-0 text-[12px] ${st.toneClass}`}>{st.label}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
                        <span>
                          {pack.gamesCount} 局棋谱 · v{pack.version} · 更新于{' '}
                          {formatDateShort(pack.updatedAt)}
                        </span>
                        {TARGET_LOCALES.map((loc) => {
                          const tr = pack.translations?.[loc];
                          const badge = getTranslationBadge(loc, Boolean(tr?.title?.trim()), {
                            status: tr?.status,
                            isStale: tr?.isStale,
                            updatedAt: tr?.updatedAt,
                          });
                          return (
                            <span
                              key={loc}
                              title={`${LOCALE_LABELS[loc].full}: ${badge.label}`}
                              className={`inline-flex items-center rounded border px-1 py-0 text-[10px] leading-4 ${badge.className}`}
                            >
                              {LOCALE_LABELS[loc].short}
                            </span>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openPackI18nModal(pack)}
                          aria-label={`多语言 ${pack.title}`}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--xq-border)] px-3 text-[13px] text-[var(--xq-text-primary)] whitespace-nowrap"
                        >
                          <Languages className="h-4 w-4" />
                          <span>多语言</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openPackDrawer(pack)}
                          className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[13px] font-medium text-[var(--xq-text-primary)] whitespace-nowrap"
                        >
                          <BookOpen className="h-4 w-4" />
                          管理棋谱 ({pack.gamesCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditPackModal(pack)}
                          aria-label={`编辑谱包 ${pack.title}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--xq-border)] text-[var(--xq-text-secondary)]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePackStatus(pack)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--xq-border)] px-3.5 text-[13px] font-medium text-[var(--xq-text-secondary)] whitespace-nowrap"
                        >
                          {pack.status === 'published' ? '下线' : '发布'}
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeletePack(pack)}
                          aria-label={`删除谱包 ${pack.title}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--xq-border)] text-[var(--xq-crimson)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* ==================== PACK GAMES SLIDE-OVER DRAWER ==================== */}
      {activePack && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActivePack(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${activePack.title} 棋谱管理`}
            className="flex h-full w-full max-w-2xl flex-col border-l border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] shadow-2xl"
          >
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--xq-border)] px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-[var(--xq-text-primary)] truncate">
                    {activePack.title}
                  </h3>
                  <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                    v{activePack.version}
                  </span>
                </div>
                <p className="font-mono-num mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
                  {activePack.slug} · 当前共 {packGames.length} 局 · 更新于{' '}
                  {formatDateTime(activePack.updatedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePack(null)}
                aria-label="关闭谱包管理抽屉"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-5">
              {/* PGN Batch Importer */}
              <div className="space-y-2.5 border-b border-[var(--xq-border)] pb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--xq-text-primary)]">
                    批量导入多局 PGN 棋谱
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPgnImportText(SAMPLE_MULTI_PGN);
                        setPgnPreview(null);
                      }}
                      className="min-h-[34px] rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] whitespace-nowrap"
                    >
                      填入示例 PGN
                    </button>
                    <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] whitespace-nowrap">
                      <FileUp className="h-3.5 w-3.5" />
                      上传 .pgn 文件
                      <input
                        type="file"
                        accept=".pgn,.txt,text/plain"
                        onChange={handlePgnFileUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                <textarea
                  rows={5}
                  value={pgnImportText}
                  onChange={(e) => {
                    setPgnImportText(e.target.value);
                    setPgnPreview(null);
                  }}
                  placeholder="粘贴或上传 PGN（支持 ICCS / 中文纵线记谱、变着与评注），重复对局自动跳过..."
                  className="font-mono-num w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] p-3 text-[12px] text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12px] text-[var(--xq-text-secondary)]">
                    <label htmlFor="pgn-default-category">默认分类：</label>
                    <select
                      id="pgn-default-category"
                      value={importDefaultCategory}
                      onChange={(e) => {
                        setImportDefaultCategory(e.target.value as PackGameCategory);
                        setPgnPreview(null);
                      }}
                      className="rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 py-1 text-[12px] text-[var(--xq-text-primary)]"
                    >
                      {(Object.keys(PACK_GAME_CATEGORY_LABELS) as PackGameCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {PACK_GAME_CATEGORY_LABELS[cat]} ({cat})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePreviewPackGames}
                      disabled={!pgnImportText.trim() || previewingPgn || importingPgn}
                      className="inline-flex min-h-[42px] md:min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {previewingPgn ? '预检中...' : '预检'}
                    </button>
                    <button
                      type="button"
                      onClick={handleImportPackGames}
                      disabled={!pgnImportText.trim() || importingPgn || previewingPgn}
                      className="inline-flex min-h-[42px] md:min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {importingPgn ? '解析导入中...' : '解析并导入谱包'}
                    </button>
                  </div>
                </div>

                {pgnPreview && (
                  <div className="rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <div className="flex flex-wrap items-center gap-3 font-mono-num">
                        <span className="text-[var(--xq-text-primary)] font-semibold">
                          总计 {pgnPreview.total} 局
                        </span>
                        <span className="text-emerald-400">
                          可导入 {pgnPreview.validCount}
                        </span>
                        <span className="text-amber-400">
                          重复跳过 {pgnPreview.duplicateCount}
                        </span>
                        <span className={pgnPreview.invalidCount > 0 ? 'text-rose-400' : 'text-[var(--xq-text-muted)]'}>
                          异常 {pgnPreview.invalidCount}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPgnPreview(null)}
                        className="text-[11px] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
                      >
                        收起
                      </button>
                    </div>
                    <div className="max-h-48 overflow-y-auto divide-y divide-[var(--xq-border)] rounded border border-[var(--xq-border)]">
                      {pgnPreview.items.map((item) => (
                        <div
                          key={`${item.index}-${item.title}`}
                          className="flex items-start justify-between gap-2 px-2.5 py-1.5 text-[12px]"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                                #{item.index}
                              </span>
                              <span className="font-medium text-[var(--xq-text-primary)] truncate">
                                {item.title || '未命名棋谱'}
                              </span>
                              <span className="text-[11px] text-[var(--xq-text-muted)]">
                                [{item.category}] · {item.movesCount}手
                                {item.variationCount > 0 ? ` · ${item.variationCount}变着` : ''}
                                {item.commentsCount > 0 ? ` · ${item.commentsCount}评注` : ''}
                              </span>
                            </div>
                            {item.error && (
                              <div className="text-[11px] text-rose-400 mt-0.5 break-all">
                                {item.error}
                              </div>
                            )}
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                              !item.valid
                                ? 'bg-rose-500/15 text-rose-300'
                                : item.duplicate
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {!item.valid ? '异常' : item.duplicate ? '重复跳过' : '可导入'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Games List */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-[var(--xq-text-primary)]">
                      谱包内棋谱目录
                    </span>
                    <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                      共 {packGames.length} 局
                    </span>
                  </div>
                  {packGames.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBatchTranslateMode('pack_games')}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-violet-500/45 bg-violet-500/15 px-2.5 text-[12px] font-medium text-violet-200 hover:bg-violet-500/25 cursor-pointer whitespace-nowrap"
                    >
                      <Languages className="h-3.5 w-3.5" />
                      AI 批量翻译本包棋谱
                    </button>
                  )}
                </div>

                {packGamesLoading ? (
                  <div className="space-y-2.5">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-14 rounded-lg bg-[var(--xq-bg-elevated)]/70 animate-pulse"
                      />
                    ))}
                  </div>
                ) : packGames.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[var(--xq-border-strong)] px-4 py-10 text-center text-[13px] text-[var(--xq-text-muted)]">
                    当前谱包暂无棋谱，请在上方粘贴或上传多局 PGN 导入。
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--xq-border)] rounded-lg border border-[var(--xq-border)]">
                    {packGames.map((game) => (
                      <div
                        key={game.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3.5 py-3 hover:bg-[var(--xq-bg-elevated)]/40"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                              #{game.sortOrder}
                            </span>
                            <span className="text-[13px] font-medium text-[var(--xq-text-primary)] truncate">
                              {game.title}
                            </span>
                            <select
                              aria-label={`修改棋谱 ${game.title} 分类`}
                              disabled={updatingGameId === game.id}
                              value={
                                game.category && game.category in PACK_GAME_CATEGORY_LABELS
                                  ? game.category
                                  : 'modern'
                              }
                              onChange={(e) =>
                                void handleChangeGameCategory(
                                  game,
                                  e.target.value as PackGameCategory,
                                )
                              }
                              className="rounded border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--xq-text-secondary)]"
                            >
                              {(Object.keys(PACK_GAME_CATEGORY_LABELS) as PackGameCategory[]).map(
                                (cat) => (
                                  <option key={cat} value={cat}>
                                    {PACK_GAME_CATEGORY_LABELS[cat]}
                                  </option>
                                ),
                              )}
                            </select>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--xq-text-muted)]">
                            <span className="truncate">
                              {game.event || '精选收录'}
                              {game.opening ? ` · ${game.opening}` : ''} ·{' '}
                              <span className="font-mono-num">{game.result}</span>
                            </span>
                            {TARGET_LOCALES.map((loc) => {
                              const tr = game.translations?.[loc];
                              const badge = getTranslationBadge(loc, Boolean(tr?.title?.trim()), {
                                status: tr?.status,
                                isStale: tr?.isStale,
                                updatedAt: tr?.updatedAt,
                              });
                              return (
                                <span
                                  key={loc}
                                  title={`${LOCALE_LABELS[loc].full}: ${badge.label}${
                                    tr?.updatedAt ? ` · ${formatDateTime(tr.updatedAt)}` : ''
                                  }`}
                                  className={`inline-flex items-center rounded border px-1 py-0 text-[10px] leading-4 ${badge.className}`}
                                >
                                  {LOCALE_LABELS[loc].short}
                                </span>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setTranslatingGame(game)}
                            className="inline-flex min-h-[40px] md:min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] font-medium text-[var(--xq-accent)] hover:border-[var(--xq-accent)] whitespace-nowrap"
                          >
                            <Languages className="h-3.5 w-3.5" />
                            译文/注释
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setBoardPreview({
                                title: game.title,
                                subtitle: `${activePack.title} · ${game.event || '官方收录'}`,
                                pgn: game.pgnText,
                                redFallback: game.redPlayer,
                                blackFallback: game.blackPlayer,
                              })
                            }
                            className="inline-flex min-h-[40px] md:min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            打谱推演
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeletePackGame(game)}
                            aria-label={`移除棋谱 ${game.title}`}
                            className="inline-flex min-h-[40px] min-w-[40px] md:min-h-[32px] md:min-w-[32px] items-center justify-center rounded-md border border-[var(--xq-border)] text-[var(--xq-text-muted)] hover:border-[var(--xq-crimson)]/50 hover:text-[var(--xq-crimson)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== BOARD INSPECTION MODAL ==================== */}
      {boardPreview && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setBoardPreview(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={boardPreview.title}
            className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 shadow-2xl pb-safe"
          >
            <div className="flex items-start justify-between gap-3 mb-3.5">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-[var(--xq-text-primary)] truncate">
                  {boardPreview.title}
                </h3>
                {boardPreview.subtitle && (
                  <p className="mt-0.5 text-[12px] text-[var(--xq-text-muted)] truncate">
                    {boardPreview.subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setBoardPreview(null)}
                aria-label="关闭棋盘推演弹窗"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <XiangqiMiniBoard
              pgn={boardPreview.pgn}
              fen={boardPreview.fen}
              moves={boardPreview.moves}
              redFallback={boardPreview.redFallback}
              blackFallback={boardPreview.blackFallback}
            />

            {boardPreview.hint && (
              <p className="mt-3 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3.5 py-2.5 text-[12px] leading-relaxed text-[var(--xq-text-secondary)]">
                <span className="font-semibold text-[var(--xq-text-primary)]">解题提示：</span>
                {boardPreview.hint}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ==================== EDIT PACK METADATA MODAL ==================== */}
      {editingPack && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingPackEdit) setEditingPack(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`编辑谱包 ${editingPack.title}`}
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 shadow-2xl pb-safe"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-[var(--xq-text-primary)] truncate">
                  编辑谱包信息
                </h3>
                <p className="font-mono-num mt-0.5 text-[12px] text-[var(--xq-text-muted)] truncate">
                  {editingPack.slug} · v{editingPack.version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingPackEdit && setEditingPack(null)}
                aria-label="关闭编辑谱包弹窗"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSavePackEdit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">
                  谱包名称 *
                </label>
                <input
                  type="text"
                  required
                  value={editPackTitle}
                  onChange={(e) => setEditPackTitle(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[13px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">
                    分类
                  </label>
                  <SelectDropdown
                    value={editPackCategory}
                    options={PACK_CATEGORY_OPTIONS}
                    onChange={(val) => setEditPackCategory(val)}
                    ariaLabel="谱包分类"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--xq-text-secondary)]">
                    访问权限
                  </label>
                  <SelectDropdown
                    value={editPackTier}
                    options={PACK_TIER_OPTIONS}
                    onChange={(val) => setEditPackTier(val)}
                    ariaLabel="谱包权限"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingPackEdit}
                  onClick={() => setEditingPack(null)}
                  className="min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] px-4 text-[13px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={savingPackEdit}
                  className="min-h-[40px] rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
                >
                  {savingPackEdit ? '保存中...' : '保存修改'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== PACK I18N MODAL ==================== */}
      {editingPackI18n && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingPackI18n) setEditingPackI18n(null);
          }}
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
                谱包四语言文案 · {editingPackI18n.pack.title}
              </h3>
              <button
                type="button"
                onClick={() => !savingPackI18n && setEditingPackI18n(null)}
                className="p-1 text-[var(--xq-text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <LocaleTabsEditor
              fields={PACK_I18N_FIELDS}
              values={editingPackI18n.values}
              statuses={editingPackI18n.statuses}
              onChange={(values) =>
                setEditingPackI18n((prev) => (prev ? { ...prev, values } : null))
              }
              api={api}
              entityType="content_pack"
              entityId={editingPackI18n.pack.id}
              onNotify={onNotify}
              onAfterRemoteAction={async () => {
                await loadAll();
                onDataMutated();
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingPackI18n}
                onClick={() => setEditingPackI18n(null)}
                className="rounded-lg border border-[var(--xq-border)] px-3.5 py-2 text-xs text-[var(--xq-text-secondary)]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingPackI18n}
                onClick={() => void handleSavePackI18n()}
                className="rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-xs font-semibold text-[var(--xq-accent-fg)]"
              >
                {savingPackI18n ? '保存中…' : '保存四语言'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== POOL ITEM I18N MODAL ==================== */}
      {editingPoolI18n && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingPoolI18n) setEditingPoolI18n(null);
          }}
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
                残局题四语言文案 · {editingPoolI18n.item.title}
              </h3>
              <button
                type="button"
                onClick={() => !savingPoolI18n && setEditingPoolI18n(null)}
                className="p-1 text-[var(--xq-text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <LocaleTabsEditor
              fields={PUZZLE_I18N_FIELDS}
              values={editingPoolI18n.values}
              statuses={editingPoolI18n.statuses}
              onChange={(values) =>
                setEditingPoolI18n((prev) => (prev ? { ...prev, values } : null))
              }
              api={api}
              entityType="puzzle_pool"
              entityId={editingPoolI18n.item.id}
              onNotify={onNotify}
              onAfterRemoteAction={async () => {
                await loadAll();
                setEditingPoolI18n(null);
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingPoolI18n}
                onClick={() => setEditingPoolI18n(null)}
                className="rounded-lg border border-[var(--xq-border)] px-3.5 py-2 text-xs text-[var(--xq-text-secondary)]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingPoolI18n}
                onClick={() => void handleSavePoolI18n()}
                className="rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-xs font-semibold text-[var(--xq-accent-fg)]"
              >
                {savingPoolI18n ? '保存中…' : '保存四语言'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingOverrideI18n && (
        <DailyPuzzleOverrideI18nModal
          item={editingOverrideI18n.item}
          fields={PUZZLE_I18N_FIELDS}
          values={editingOverrideI18n.values}
          statuses={editingOverrideI18n.statuses}
          saving={savingOverrideI18n}
          api={api}
          onChange={(values) =>
            setEditingOverrideI18n((prev) => (prev ? { ...prev, values } : null))
          }
          onClose={() => setEditingOverrideI18n(null)}
          onSave={() => void handleSaveOverrideI18n()}
          onNotify={onNotify}
          onAfterRemoteAction={async () => {
            await loadAll();
            setEditingOverrideI18n(null);
          }}
        />
      )}

      {/* ==================== MOVE COMMENTS TRANSLATOR MODAL ==================== */}
      {activePack && translatingGame && (
        <MoveCommentsTranslator
          api={api}
          packId={activePack.id}
          packTitle={activePack.title}
          game={translatingGame}
          onClose={() => setTranslatingGame(null)}
          onSaved={async () => {
            const gamesRes = await api.getPackGames(activePack.id);
            setPackGames(gamesRes.games);
            const updated = gamesRes.games.find((g) => g.id === translatingGame.id) || null;
            setTranslatingGame(updated);
            await loadAll();
            onDataMutated();
          }}
          onNotify={onNotify}
        />
      )}

      {/* ==================== BATCH AI TRANSLATE MODAL ==================== */}
      <BatchTranslateModal
        open={batchTranslateMode !== null}
        entityType={batchTranslateMode === 'pack_games' ? 'content_pack_game' : 'content_pack'}
        entityLabel={
          batchTranslateMode === 'pack_games' && activePack
            ? `谱包棋谱 · ${activePack.title}`
            : '云端棋谱包'
        }
        api={api}
        selectedEntityIds={
          batchTranslateMode === 'pack_games' ? packGames.map((g) => g.id) : undefined
        }
        allEntityIds={
          batchTranslateMode === 'pack_games'
            ? packGames.map((g) => g.id)
            : packs.map((p) => p.id)
        }
        pendingEntityIds={
          batchTranslateMode === 'pack_games' ? pendingPackGameIds : pendingPackIds
        }
        pendingEstimate={
          batchTranslateMode === 'pack_games'
            ? pendingPackGameIds.length
            : pendingPackIds.length
        }
        initialScope={batchTranslateMode === 'pack_games' ? 'selected' : 'all'}
        onClose={() => setBatchTranslateMode(null)}
        onProgressReload={async () => {
          if (batchTranslateMode === 'pack_games' && activePack) {
            const [gamesRes] = await Promise.all([api.getPackGames(activePack.id), loadAll()]);
            setPackGames(gamesRes.games);
          } else {
            await loadAll();
          }
          onDataMutated();
        }}
        onNotify={onNotify}
      />

      {/* ==================== CONFIRMATION DIALOG ==================== */}
      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        impacts={pendingConfirm?.impacts}
        danger={pendingConfirm?.danger}
        confirmLabel={pendingConfirm?.confirmLabel}
        loading={confirmLoading}
        onConfirm={runConfirmedAction}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
