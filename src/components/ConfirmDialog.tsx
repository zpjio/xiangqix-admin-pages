import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  impacts?: string[];
  danger?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  requireInputText?: string;
  requireInputLabel?: string;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  impacts,
  danger = false,
  confirmLabel = '确认执行',
  cancelLabel = '取消',
  requireInputText,
  requireInputLabel,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open, requireInputText]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const canConfirm =
    !loading && (!requireInputText || typed.trim() === requireInputText.trim());

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 shadow-2xl pb-safe"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--xq-border-strong)] sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {danger && (
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--xq-crimson)]"
                aria-hidden="true"
              />
            )}
            <h3
              id="confirm-dialog-title"
              className="text-base font-semibold text-[var(--xq-text-primary)]"
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="关闭确认框"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--xq-text-secondary)]">
          {description}
        </p>

        {impacts && impacts.length > 0 && (
          <ul className="mt-3 space-y-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3.5 py-2.5 text-[12px] text-[var(--xq-text-secondary)]">
            {impacts.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className={danger ? 'text-[var(--xq-crimson)]' : 'text-[var(--xq-amber)]'}>
                  ·
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        )}

        {requireInputText && (
          <div className="mt-4">
            <label
              htmlFor="confirm-gate-input"
              className="block text-[12px] text-[var(--xq-text-secondary)] mb-1.5"
            >
              {requireInputLabel || '请输入以下校验字符以解锁高危操作：'}{' '}
              <span className="font-mono-num font-semibold text-[var(--xq-crimson)] select-all">
                {requireInputText}
              </span>
            </label>
            <input
              id="confirm-gate-input"
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requireInputText}
              autoComplete="off"
              className="font-mono-num w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2.5 text-[13px] text-[var(--xq-text-primary)] focus:border-[var(--xq-crimson)] focus:outline-none"
            />
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-4 py-2 text-[13px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-4 py-2 text-[13px] font-semibold transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
              danger
                ? 'bg-[var(--xq-crimson)] text-white hover:brightness-110'
                : 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] hover:brightness-110'
            }`}
          >
            {loading ? '执行中...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
