import { X } from 'lucide-react';
import type { ToastItem } from '../types/admin';

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-[70px] md:bottom-5 right-3 sm:right-5 z-[70] flex w-[min(360px,calc(100vw-1.5rem))] flex-col gap-2 pointer-events-none"
    >
      {toasts.map((t) => {
        const toneColor =
          t.tone === 'error'
            ? 'text-[var(--xq-crimson)]'
            : t.tone === 'warning'
              ? 'text-[var(--xq-amber)]'
              : t.tone === 'info'
                ? 'text-[var(--xq-celadon)]'
                : 'text-[var(--xq-jade)]';
        const toneLabel =
          t.tone === 'error'
            ? '错误'
            : t.tone === 'warning'
              ? '提醒'
              : t.tone === 'info'
                ? '提示'
                : '已完成';

        return (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex items-start justify-between gap-3 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3.5 py-3 shadow-lg transition-all duration-150"
          >
            <div className="min-w-0 text-[13px] leading-snug">
              <span className={`font-semibold mr-2 ${toneColor}`}>{toneLabel}</span>
              <span className="text-[var(--xq-text-primary)] break-words">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="关闭通知"
              className="shrink-0 rounded p-1 text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
