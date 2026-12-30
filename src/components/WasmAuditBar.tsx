import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FolderOpen,
  Link2,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  formatEngineScore,
  wasmAuditClient,
  type AuditSeverity,
  type PuzzleAuditReport,
  type WasmEngineStatus,
} from '../lib/wasmEngineAudit';

export function useWasmEngineStatus(): WasmEngineStatus {
  const [status, setStatus] = useState<WasmEngineStatus>(() => wasmAuditClient.getStatus());

  useEffect(() => {
    void wasmAuditClient.hydrateFromCache();
    return wasmAuditClient.subscribe(() => {
      setStatus(wasmAuditClient.getStatus());
    });
  }, []);

  return status;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface WasmAuditBarProps {
  compact?: boolean;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function WasmAuditBar({ compact = false, onNotify }: WasmAuditBarProps) {
  const status = useWasmEngineStatus();
  const wasmInputRef = useRef<HTMLInputElement | null>(null);
  const nnueInputRef = useRef<HTMLInputElement | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showUrlLoader, setShowUrlLoader] = useState(false);
  const [urlKind, setUrlKind] = useState<'wasm' | 'nnue'>('wasm');
  const [urlText, setUrlText] = useState('');
  const [urlBusy, setUrlBusy] = useState(false);

  const handlePickWasm = async (file: File | null) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      await wasmAuditClient.loadWasmBytes(buf, file.name);
      onNotify?.(`已加载 WASM 引擎「${file.name}」（已缓存至浏览器）`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : '加载 WASM 文件失败', 'error');
    }
  };

  const handlePickNnue = async (file: File | null) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      await wasmAuditClient.loadNnueBytes(buf, file.name);
      onNotify?.(`已加载 NNUE 权重「${file.name}」（精度已增强）`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : '加载 NNUE 权重失败', 'error');
    }
  };

  const handleFetchUrl = async () => {
    if (!urlText.trim()) return;
    setUrlBusy(true);
    try {
      await wasmAuditClient.loadFromUrl(urlText, urlKind);
      onNotify?.(
        urlKind === 'wasm' ? '已从 URL 拉取并激活 WASM 引擎' : '已从 URL 拉取并激活 NNUE 权重',
        'success',
      );
      setUrlText('');
      setShowUrlLoader(false);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : '从 URL 拉取失败', 'error');
    } finally {
      setUrlBusy(false);
    }
  };

  const handleClear = async () => {
    await wasmAuditClient.clearCache();
    onNotify?.('已清除浏览器缓存的 WASM 引擎与权重', 'info');
  };

  const badgeCls =
    status.phase === 'ready'
      ? 'border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
      : status.phase === 'error'
        ? 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
        : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)]';

  return (
    <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badgeCls}`}
          >
            <Cpu className="h-3 w-3 shrink-0" />
            {status.phase === 'ready'
              ? `深度质检引擎就绪 · ${status.nnueLoaded ? 'NNUE' : 'HCE'}`
              : status.phase === 'loading'
                ? '正在加载深度质检引擎…'
                : status.phase === 'error'
                  ? '深度质检引擎异常'
                  : '深度质检引擎未就绪'}
          </span>
          {status.phase === 'ready' && status.wasmName && !compact && (
            <span className="text-[11px] text-[var(--xq-text-muted)] truncate max-w-[260px]">
              {status.wasmName}（{formatBytes(status.wasmSize)}）
              {status.nnueName ? ` + ${status.nnueName}（${formatBytes(status.nnueSize)}）` : ''}
            </span>
          )}
          {status.phase === 'idle' && !compact && (
            <span className="text-[11px] text-[var(--xq-text-muted)]">
              未检测到预置引擎，可点右侧「高级」手动载入，不影响正常上传
            </span>
          )}
          {status.phase === 'error' && status.error && (
            <span className="text-[11px] text-[var(--xq-crimson)] truncate max-w-[320px]" title={status.error}>
              {status.error}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setShowAdvanced((prev) => {
              if (prev) setShowUrlLoader(false);
              return !prev;
            });
          }}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] cursor-pointer"
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>高级</span>
          {showAdvanced ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      {showAdvanced && (
        <div className="space-y-2 pt-2 border-t border-[var(--xq-border)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--xq-text-muted)]">
              默认自动加载预置引擎与 NNUE 权重，仅在本地调试或更换版本时需手动操作
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={wasmInputRef}
                type="file"
                accept=".wasm,application/wasm"
                className="hidden"
                onChange={(e) => {
                  void handlePickWasm(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <input
                ref={nnueInputRef}
                type="file"
                accept=".xqnn,.nnue,.bin"
                className="hidden"
                onChange={(e) => {
                  void handlePickNnue(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => wasmInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer"
              >
                <FolderOpen className="h-3 w-3" />
                <span>{status.phase === 'ready' ? '更换 .wasm' : '载入 .wasm'}</span>
              </button>
              <button
                type="button"
                onClick={() => nnueInputRef.current?.click()}
                title="可选：加载 .xqnn 权重可提升残局与复杂战术评分准确度"
                className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                <span>{status.nnueLoaded ? '更换 .xqnn' : '+ .xqnn（可选）'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowUrlLoader((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                <Link2 className="h-3 w-3" />
                <span>URL</span>
              </button>
              {(status.phase === 'ready' || status.wasmName) && (
                <button
                  type="button"
                  onClick={() => void handleClear()}
                  title="清除浏览器缓存的 WASM 与权重"
                  className="inline-flex items-center rounded-md border border-[var(--xq-border)] p-1 text-[var(--xq-text-muted)] hover:border-[var(--xq-crimson)] hover:text-[var(--xq-crimson)] cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {showUrlLoader && (
            <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-[var(--xq-border)]">
              <select
                value={urlKind}
                onChange={(e) => setUrlKind(e.target.value as 'wasm' | 'nnue')}
                className="rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2 py-1 text-[11px] text-[var(--xq-text-primary)]"
              >
                <option value="wasm">.wasm 引擎</option>
                <option value="nnue">.xqnn 权重</option>
              </select>
              <input
                type="url"
                value={urlText}
                onChange={(e) => setUrlText(e.target.value)}
                placeholder={
                  urlKind === 'wasm'
                    ? '输入 xiangqix_engine.wasm 的 HTTPS 地址（需支持 CORS）'
                    : '输入 .xqnn 权重文件的 HTTPS 地址（需支持 CORS）'
                }
                className="flex-1 min-w-[220px] rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 py-1 text-[11px] font-mono text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
              />
              <button
                type="button"
                disabled={urlBusy || !urlText.trim()}
                onClick={() => void handleFetchUrl()}
                className="rounded-md bg-[var(--xq-accent-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-accent-fg)] disabled:opacity-50 cursor-pointer"
              >
                {urlBusy ? '拉取中…' : '拉取并缓存'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface SinglePuzzleAuditCardProps {
  status: WasmEngineStatus;
  running: boolean;
  report: PuzzleAuditReport | null;
  onRerun: () => void;
  onApplyEngineFirstMove?: (move: string) => void;
}

export function SinglePuzzleAuditCard({
  status,
  running,
  report,
  onRerun,
  onApplyEngineFirstMove,
}: SinglePuzzleAuditCardProps) {
  if (status.phase !== 'ready') {
    return null;
  }

  const toneCls =
    running || !report
      ? 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)]'
      : report.severity === 'pass'
        ? 'border-[var(--xq-jade)]/40 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
        : report.severity === 'high'
          ? 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
          : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300';

  const canAdoptBestMove =
    Boolean(report?.engineBestMove) &&
    report?.engineBestMove !== report?.expectedFirstMove &&
    Boolean(onApplyEngineFirstMove);

  return (
    <div className={`rounded-lg border px-3 py-2.5 text-[12px] space-y-2 ${toneCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium">
          {running ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
          ) : !report ? (
            <Cpu className="h-3.5 w-3.5 shrink-0" />
          ) : report.severity === 'pass' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : report.severity === 'high' ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            {running
              ? '引擎深度质检中（MultiPV=2）…'
              : !report
                ? '等待填写 FEN 与正解着法后自动质检'
                : report.severity === 'pass'
                  ? '引擎深度质检通过（未发现漏算或明显多解）'
                  : report.severity === 'high'
                    ? `发现 ${report.issues.length} 项高危问题，建议核对后再保存`
                    : `发现 ${report.issues.length} 项质检预警`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {canAdoptBestMove && report?.engineBestMove && (
            <button
              type="button"
              onClick={() => onApplyEngineFirstMove?.(report.engineBestMove!)}
              className="inline-flex items-center gap-1 rounded-md border border-current/30 bg-[var(--xq-bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer"
            >
              <Wand2 className="h-3 w-3" />
              <span>首着改为 {report.engineBestMove}</span>
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={onRerun}
            className="inline-flex items-center gap-1 rounded-md border border-current/30 px-2 py-0.5 text-[11px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${running ? 'animate-spin' : ''}`} />
            <span>重测</span>
          </button>
        </div>
      </div>

      {report && !running && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono opacity-90">
            <span>
              引擎首推：{report.engineBestMove || '—'}（{formatEngineScore(report.scoreCp, report.mateIn)}）
            </span>
            {report.secondMove && (
              <span>
                次选：{report.secondMove}（{formatEngineScore(report.secondScoreCp, report.secondMateIn)}）
              </span>
            )}
            <span>
              深度 d{report.depth} · {report.elapsedMs}ms · {report.nnue ? 'NNUE' : 'HCE'}
            </span>
          </div>

          {report.issues.length > 0 && (
            <ul className="list-disc pl-4 space-y-1 text-[11px]">
              {report.issues.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`}>
                  <span className="font-semibold">{issue.title}：</span>
                  {issue.detail}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export interface BatchAuditBulkAction {
  key: string;
  label: string;
  tone?: 'primary' | 'danger' | 'neutral';
  disabled?: boolean;
  onClick: () => void;
}

interface BatchAuditSummaryBoxProps {
  title?: string;
  running: boolean;
  doneCount: number;
  totalCount: number;
  reports: PuzzleAuditReport[];
  onAbort: () => void;
  onDismiss?: () => void;
  bulkActions?: BatchAuditBulkAction[];
  onExcludeItem?: (itemKey: string) => void;
  onApplyEngineFirstMove?: (itemKey: string, bestMove: string) => void;
  onEditItem?: (itemKey: string) => void;
  onDeleteItem?: (itemKey: string) => void;
}

export function BatchAuditSummaryBox({
  title = '引擎深度质检',
  running,
  doneCount,
  totalCount,
  reports,
  onAbort,
  onDismiss,
  bulkActions,
  onExcludeItem,
  onApplyEngineFirstMove,
  onEditItem,
  onDeleteItem,
}: BatchAuditSummaryBoxProps) {
  const [filter, setFilter] = useState<'all' | AuditSeverity>('all');

  if (!running && reports.length === 0) return null;

  const highCount = reports.filter((r) => r.severity === 'high').length;
  const warnCount = reports.filter((r) => r.severity === 'warn').length;
  const passCount = reports.filter((r) => r.severity === 'pass').length;

  const filtered = reports.filter((r) => (filter === 'all' ? r.severity !== 'pass' : r.severity === filter));
  const displayList = filter === 'all' && highCount === 0 && warnCount === 0 ? reports : filtered;
  const pct = totalCount > 0 ? Math.min(100, Math.round((doneCount / totalCount) * 100)) : 0;

  return (
    <div className="rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3.5 py-2.5 text-[12px] space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-[var(--xq-text-primary)]">
          <Cpu className="h-4 w-4 text-[var(--xq-accent)] shrink-0" />
          <span>
            {running
              ? `${title}进行中：${doneCount} / ${totalCount} 题（${pct}%）`
              : `${title}完成：共 ${reports.length} 题 · 高危 ${highCount} · 预警 ${warnCount} · 通过 ${passCount}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {running ? (
            <button
              type="button"
              onClick={onAbort}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-crimson)]/50 bg-[var(--xq-crimson-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-crimson)] cursor-pointer"
            >
              <Square className="h-3 w-3" />
              <span>停止质检</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              {(
                [
                  ['all', `异常 (${highCount + warnCount})`],
                  ['high', `高危 (${highCount})`],
                  ['warn', `预警 (${warnCount})`],
                  ['pass', `通过 (${passCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-md px-2 py-0.5 border cursor-pointer ${
                    filter === key
                      ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)]'
                      : 'border-[var(--xq-border)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)]'
                  }`}
                >
                  {label}
                </button>
              ))}
              {onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  title="关闭质检报告"
                  className="ml-1 rounded-md p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {running && (
        <div className="h-1.5 w-full rounded-full bg-[var(--xq-border)] overflow-hidden">
          <div
            className="h-full bg-[var(--xq-accent-bg)] transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      {!running && bulkActions && bulkActions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--xq-border)]">
          <span className="text-[11px] text-[var(--xq-text-muted)] mr-1">快捷处理：</span>
          {bulkActions.map((act) => {
            const toneCls =
              act.tone === 'danger'
                ? 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)] hover:brightness-105'
                : act.tone === 'primary'
                  ? 'border-[var(--xq-accent)]/40 bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] hover:brightness-105'
                  : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]';
            return (
              <button
                key={act.key}
                type="button"
                disabled={act.disabled}
                onClick={act.onClick}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium disabled:opacity-50 cursor-pointer ${toneCls}`}
              >
                {act.label}
              </button>
            );
          })}
        </div>
      )}

      {!running && highCount === 0 && warnCount === 0 && reports.length > 0 && filter === 'all' && (
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--xq-jade)]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>全部 {reports.length} 题未检测到一步杀漏算、错着或明显多解。</span>
        </div>
      )}

      {displayList.length > 0 && !(filter === 'all' && highCount === 0 && warnCount === 0) && (
        <div className="max-h-[260px] overflow-y-auto divide-y divide-[var(--xq-border)] rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]">
          {displayList.slice(0, 80).map((r) => {
            const canFixFirstMove =
              !running &&
              Boolean(onApplyEngineFirstMove) &&
              Boolean(r.engineBestMove) &&
              r.engineBestMove !== r.expectedFirstMove;
            return (
              <div key={r.itemKey} className="px-2.5 py-2 space-y-1 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${
                        r.severity === 'high'
                          ? 'bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                          : r.severity === 'warn'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                      }`}
                    >
                      {r.severity === 'high' ? '高危' : r.severity === 'warn' ? '预警' : '通过'}
                    </span>
                    <span className="font-mono text-[var(--xq-text-primary)]">{r.itemKey}</span>
                    <span className="text-[var(--xq-text-secondary)] truncate">{r.title}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] text-[var(--xq-text-muted)]">
                      正解 {r.expectedFirstMove || '—'} · 引擎 {r.engineBestMove || '—'}（
                      {formatEngineScore(r.scoreCp, r.mateIn)}）
                    </span>
                    {canFixFirstMove && r.engineBestMove && (
                      <button
                        type="button"
                        onClick={() => onApplyEngineFirstMove?.(r.itemKey, r.engineBestMove!)}
                        className="inline-flex items-center gap-0.5 rounded border border-[var(--xq-accent)]/40 bg-[var(--xq-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--xq-accent)] hover:brightness-105 cursor-pointer"
                        title={`将首着改为引擎推荐着法 ${r.engineBestMove}`}
                      >
                        <Wand2 className="h-2.5 w-2.5" />
                        <span>改首着 {r.engineBestMove}</span>
                      </button>
                    )}
                    {!running && onExcludeItem && (
                      <button
                        type="button"
                        onClick={() => onExcludeItem(r.itemKey)}
                        className="inline-flex items-center gap-0.5 rounded border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--xq-crimson)] hover:brightness-105 cursor-pointer"
                        title="从本次待导入 JSON 中剔除此题"
                      >
                        <X className="h-2.5 w-2.5" />
                        <span>不导入</span>
                      </button>
                    )}
                    {!running && onEditItem && (
                      <button
                        type="button"
                        onClick={() => onEditItem(r.itemKey)}
                        className="inline-flex items-center gap-0.5 rounded border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer"
                        title="打开编辑器修正此题"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                        <span>编辑</span>
                      </button>
                    )}
                    {!running && onDeleteItem && (
                      <button
                        type="button"
                        onClick={() => onDeleteItem(r.itemKey)}
                        className="inline-flex items-center gap-0.5 rounded border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--xq-crimson)] hover:brightness-105 cursor-pointer"
                        title="删除此历史题目"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                        <span>删除</span>
                      </button>
                    )}
                  </div>
                </div>
                {r.issues.length > 0 && (
                  <ul className="list-disc pl-4 text-[var(--xq-text-secondary)] space-y-0.5">
                    {r.issues.map((issue, idx) => (
                      <li key={`${r.itemKey}-${issue.code}-${idx}`}>
                        <span className="font-medium text-[var(--xq-text-primary)]">{issue.title}：</span>
                        {issue.detail}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
