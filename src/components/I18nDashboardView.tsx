import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Languages,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { formatDateTime } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import {
  ALL_LOCALES,
  TARGET_LOCALES,
  type EntityCoverageRow,
  type LocaleCode,
  type ToastItem,
  type TranslationJobDto,
} from '../types/admin';
import { BatchTranslateModal } from './BatchTranslateModal';
import { LOCALE_LABELS } from './LocaleTabsEditor';

interface I18nDashboardViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
}

const ENTITY_LABELS: Record<string, string> = {
  content_pack: '官方精选谱包 (content_pack)',
  content_pack_game: '谱包棋谱与着法注释 (content_pack_game)',
  training_puzzle: '云端训练题库 (training_puzzle)',
  daily_puzzle: '每日一局特辑 (daily_puzzle)',
  puzzle_pool: '轮播残局池 (puzzle_pool)',
  inbox_campaign: '站内信推送活动 (inbox_campaign)',
};

export function I18nDashboardView({
  api,
  refreshSignal,
  onNotify,
}: I18nDashboardViewProps) {
  const [entities, setEntities] = useState<EntityCoverageRow[]>([]);
  const [jobs, setJobs] = useState<TranslationJobDto[]>([]);
  const [jobEntityFilter, setJobEntityFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalTarget, setModalTarget] = useState<{
    entityType: string;
    locales: LocaleCode[];
    pendingEstimate?: number;
  } | null>(null);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  const handleRetryJob = async (job: TranslationJobDto) => {
    if (retryingJobId) return;
    if (!TARGET_LOCALES.includes(job.targetLocale as LocaleCode)) {
      onNotify(`不支持重试目标语种: ${job.targetLocale}`, 'warning');
      return;
    }
    setRetryingJobId(job.id);
    try {
      const res = await api.triggerI18nTranslate({
        entityType: job.entityType,
        entityId: job.entityId,
        targetLocales: [job.targetLocale as LocaleCode],
        force: true,
      });
      if (res.succeeded > 0) {
        onNotify(`重试成功：${job.entityId} [${job.targetLocale}]`, 'success');
      } else {
        const errText = res.results.find((r) => r.error)?.error || '重试失败';
        onNotify(`重试失败：${job.entityId} [${job.targetLocale}] — ${errText}`, 'error');
      }
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '重试请求异常', 'error');
    } finally {
      setRetryingJobId(null);
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [covRes, jobsRes] = await Promise.all([
        api.getI18nCoverage(),
        api.getI18nJobs(60, jobEntityFilter),
      ]);
      setEntities(covRes.entities || []);
      setJobs(jobsRes.jobs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载多语言覆盖率失败');
    } finally {
      setLoading(false);
    }
  }, [api, jobEntityFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const kpis = useMemo(() => {
    let totalEntities = 0;
    let targetSlots = 0;
    let translatedTargetSlots = 0;
    let verifiedTargetSlots = 0;
    let staleSlots = 0;
    let missingSlots = 0;

    for (const row of entities) {
      totalEntities += row.total;
      for (const cell of row.locales) {
        if (cell.locale === 'zh-CN') continue;
        targetSlots += row.total;
        translatedTargetSlots += cell.translated;
        verifiedTargetSlots += cell.verified;
        staleSlots += cell.stale;
        missingSlots += cell.missing;
      }
    }
    const coveragePct =
      targetSlots > 0 ? Math.round((translatedTargetSlots / targetSlots) * 1000) / 10 : 100;
    return {
      totalEntities,
      coveragePct,
      verifiedTargetSlots,
      staleSlots,
      missingSlots,
    };
  }, [entities]);

  const openBatchTranslate = (row: EntityCoverageRow, targetLocales: LocaleCode[]) => {
    const pendingMax = Math.max(
      0,
      ...row.locales
        .filter((c) => targetLocales.includes(c.locale))
        .map((c) => c.missing + c.stale),
    );
    setModalTarget({
      entityType: row.entityType,
      locales: targetLocales,
      pendingEstimate: pendingMax,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--xq-text-primary)] flex items-center gap-2">
            <Languages className="h-5 w-5 text-[var(--xq-accent)]" />
            <span>四语言翻译覆盖率与 AI 批量管线</span>
          </h2>
          <p className="text-xs text-[var(--xq-text-muted)] mt-0.5">
            基于归一化 <code className="font-mono">*_i18n</code> 伴生表与{' '}
            <code className="font-mono">source_hash</code> 过期检测，复用 AI Gateway 路由{' '}
            <code className="font-mono">content_translate</code>（内置四语象棋术语词表与 CJK 泄漏校验）。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>刷新统计</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-[11px] text-[var(--xq-text-muted)]">全库可译实体总数</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--xq-text-primary)]">
            {kpis.totalEntities}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-[11px] text-[var(--xq-text-muted)]">三目标语种总体覆盖率</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--xq-jade)]">
            {kpis.coveragePct}%
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-[11px] text-[var(--xq-text-muted)]">源文更新导致过期 (Stale)</div>
          <div
            className={`mt-1 font-mono-num text-2xl font-bold ${
              kpis.staleSlots > 0 ? 'text-[var(--xq-amber)]' : 'text-[var(--xq-text-primary)]'
            }`}
          >
            {kpis.staleSlots}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-[11px] text-[var(--xq-text-muted)]">待翻译空缺槽位 (Missing)</div>
          <div
            className={`mt-1 font-mono-num text-2xl font-bold ${
              kpis.missingSlots > 0 ? 'text-violet-400' : 'text-[var(--xq-jade)]'
            }`}
          >
            {kpis.missingSlots}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* 6-Table x 4-Locale Matrix */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--xq-border)] px-5 py-3.5">
          <h3 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
            内容表 × 四语种覆盖矩阵
          </h3>
          <span className="text-[11px] text-[var(--xq-text-muted)]">
            点击单格或整行「AI 补全」将自动仅翻译缺失与过期记录（支持按批分片、随时停止与失败项一键重试）
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60 text-[var(--xq-text-muted)]">
                <th className="py-3 pl-5 pr-3 font-medium">内容实体表</th>
                <th className="px-3 py-3 font-medium">总量</th>
                {ALL_LOCALES.map((loc) => (
                  <th key={loc} className="px-3 py-3 font-medium">
                    {LOCALE_LABELS[loc].short}
                  </th>
                ))}
                <th className="py-3 pl-3 pr-5 text-right font-medium">批量操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--xq-border)]">
              {loading && entities.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[var(--xq-text-muted)]">
                    加载矩阵中…
                  </td>
                </tr>
              ) : (
                entities.map((row) => {
                  const hasNeed = row.locales.some(
                    (c) => c.locale !== 'zh-CN' && (c.missing > 0 || c.stale > 0),
                  );
                  return (
                    <tr key={row.entityType} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 pl-5 pr-3 font-medium text-[var(--xq-text-primary)]">
                        {ENTITY_LABELS[row.entityType] || row.entityType}
                      </td>
                      <td className="px-3 py-3.5 font-mono-num text-[var(--xq-text-secondary)]">
                        {row.total}
                      </td>
                      {ALL_LOCALES.map((loc) => {
                        const cell = row.locales.find((c) => c.locale === loc);
                        const translated = cell?.translated ?? 0;
                        const verified = cell?.verified ?? 0;
                        const reviewed = cell?.reviewed ?? 0;
                        const machine = cell?.machine ?? 0;
                        const stale = cell?.stale ?? 0;
                        const missing = cell?.missing ?? 0;
                        return (
                          <td key={loc} className="px-3 py-3.5">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 font-mono-num">
                                <span
                                  className={
                                    missing === 0 && stale === 0
                                      ? 'font-semibold text-[var(--xq-jade)]'
                                      : 'font-semibold text-[var(--xq-text-primary)]'
                                  }
                                >
                                  {translated}/{row.total}
                                </span>
                                {loc !== 'zh-CN' && (missing > 0 || stale > 0) && (
                                  <button
                                    type="button"
                                    onClick={() => openBatchTranslate(row, [loc])}
                                    className="rounded border border-violet-500/35 bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300 hover:bg-violet-500/25 cursor-pointer"
                                  >
                                    AI 补全
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                {verified > 0 && (
                                  <span className="text-emerald-400">审定 {verified}</span>
                                )}
                                {reviewed > 0 && (
                                  <span className="text-sky-400">复核 {reviewed}</span>
                                )}
                                {machine > 0 && (
                                  <span className="text-violet-400">AI {machine}</span>
                                )}
                                {stale > 0 && (
                                  <span className="text-amber-400">过期 {stale}</span>
                                )}
                                {missing > 0 && (
                                  <span className="text-zinc-400">缺失 {missing}</span>
                                )}
                              </div>
                            </div>
                          </td>
                        );
                      })}
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!hasNeed}
                          onClick={() => openBatchTranslate(row, TARGET_LOCALES)}
                          className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1.5 text-[11px] font-medium text-violet-300 hover:bg-violet-500/25 disabled:opacity-40 cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>补全三语</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Translation Jobs Audit Table */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--xq-border)] px-5 py-3">
          <h3 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
            AI 翻译任务审计日志 (i18n_translation_jobs)
          </h3>
          <select
            value={jobEntityFilter}
            onChange={(e) => setJobEntityFilter(e.target.value)}
            aria-label="按内容表筛选翻译日志"
            className="rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--xq-text-primary)]"
          >
            <option value="all">全部实体表</option>
            {Object.entries(ENTITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          {jobs.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--xq-text-muted)]">
              暂无 AI 翻译执行记录
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60 text-[var(--xq-text-muted)]">
                  <th className="py-2.5 pl-5 pr-3 font-medium">时间</th>
                  <th className="px-3 py-2.5 font-medium">实体与 ID</th>
                  <th className="px-3 py-2.5 font-medium">目标语种</th>
                  <th className="px-3 py-2.5 font-medium">模型 / 通道</th>
                  <th className="py-2.5 pl-3 pr-5 font-medium">结果与详情</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pl-5 pr-3 font-mono-num text-[11px] text-[var(--xq-text-muted)] whitespace-nowrap">
                      {formatDateTime(job.createdAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-[var(--xq-text-primary)]">
                        {job.entityType}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--xq-text-muted)] truncate max-w-[200px]">
                        {job.entityId}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[var(--xq-accent)]">
                      {job.targetLocale}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--xq-text-secondary)]">
                      {job.modelName || '—'}
                    </td>
                    <td className="py-2.5 pl-3 pr-5">
                      <div className="flex items-center gap-1.5">
                        {job.status === 'succeeded' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> 成功
                          </span>
                        ) : job.status === 'failed' ? (
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <AlertTriangle className="h-3.5 w-3.5" /> 失败
                          </span>
                        ) : (
                          <span className="text-amber-400">{job.status}</span>
                        )}
                        {job.errorMessage && (
                          <span
                            title={job.errorMessage}
                            className="text-[11px] text-rose-300 truncate max-w-xs"
                          >
                            {job.errorMessage}
                          </span>
                        )}
                        {job.status === 'failed' && (
                          <button
                            type="button"
                            disabled={retryingJobId === job.id}
                            onClick={() => void handleRetryJob(job)}
                            className="shrink-0 rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-300 hover:bg-violet-500/25 disabled:opacity-50 cursor-pointer"
                          >
                            {retryingJobId === job.id ? '重试中…' : '重试'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <BatchTranslateModal
        open={Boolean(modalTarget)}
        entityType={modalTarget?.entityType ?? ''}
        entityLabel={
          modalTarget ? ENTITY_LABELS[modalTarget.entityType] || modalTarget.entityType : ''
        }
        api={api}
        defaultLocales={modalTarget?.locales}
        pendingEstimate={modalTarget?.pendingEstimate}
        initialScope="20"
        onClose={() => setModalTarget(null)}
        onProgressReload={loadData}
        onNotify={onNotify}
      />
    </div>
  );
}
