import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Calendar, Sparkles, X } from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type { ToastItem, TrainingPuzzleItem } from '../types/admin';
import { ContentPublishingView } from './ContentPublishingView';
import { TrainingPuzzlesPanel } from './TrainingPuzzlesPanel';
import { XiangqiMiniBoard } from './XiangqiMiniBoard';

interface ContentHubViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onDataMutated: () => void;
}

type HubSection = 'training' | 'packs' | 'daily';

interface BoardPreviewTarget {
  title: string;
  subtitle?: string;
  hint?: string;
  fen: string;
  moves?: string[];
}

export function ContentHubView({
  api,
  refreshSignal,
  onNotify,
  onDataMutated,
}: ContentHubViewProps) {
  const [section, setSection] = useState<HubSection>('training');
  const [trainingItems, setTrainingItems] = useState<TrainingPuzzleItem[]>([]);
  const [loadingTraining, setLoadingTraining] = useState(true);
  const [boardPreview, setBoardPreview] = useState<BoardPreviewTarget | null>(null);

  const loadTrainingPuzzles = useCallback(async () => {
    setLoadingTraining(true);
    try {
      const res = await api.getTrainingPuzzles();
      setTrainingItems(res.items || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '加载云端专项训练题库失败', 'error');
    } finally {
      setLoadingTraining(false);
    }
  }, [api, onNotify]);

  useEffect(() => {
    loadTrainingPuzzles();
  }, [loadTrainingPuzzles, refreshSignal]);

  useEffect(() => {
    if (!boardPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBoardPreview(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [boardPreview]);

  const activeTrainingCount = trainingItems.filter((i) => i.isActive).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="内容中心模块切换"
          className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={section === 'training'}
            onClick={() => setSection('training')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
              section === 'training'
                ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)]'
                : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>专项训练题库</span>
            <span className={`font-mono-num text-[11px] ${section === 'training' ? 'opacity-85' : 'text-[var(--xq-text-muted)]'}`}>
              {activeTrainingCount}/{trainingItems.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={section === 'packs'}
            onClick={() => setSection('packs')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
              section === 'packs'
                ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)]'
                : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <span>云端棋谱库</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={section === 'daily'}
            onClick={() => setSection('daily')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
              section === 'daily'
                ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)]'
                : 'text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>每日一局与残局池</span>
          </button>
        </div>
      </div>

      {section === 'training' ? (
        <TrainingPuzzlesPanel
          api={api}
          items={trainingItems}
          loading={loadingTraining}
          onNotify={onNotify}
          onReload={loadTrainingPuzzles}
          onDataMutated={onDataMutated}
          onPreviewBoard={(target) => setBoardPreview(target)}
        />
      ) : (
        <ContentPublishingView
          api={api}
          refreshSignal={refreshSignal}
          mode={section}
          onNotify={onNotify}
          onDataMutated={onDataMutated}
        />
      )}

      {boardPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          onClick={() => setBoardPreview(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--xq-text-primary)]">
                  {boardPreview.title}
                </h3>
                {boardPreview.subtitle && (
                  <p className="mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
                    {boardPreview.subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setBoardPreview(null)}
                className="rounded-lg p-1.5 text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
                aria-label="关闭棋盘预览"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <XiangqiMiniBoard fen={boardPreview.fen} moves={boardPreview.moves} />

            {boardPreview.hint && (
              <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[12px] text-[var(--xq-text-secondary)]">
                {boardPreview.hint}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
