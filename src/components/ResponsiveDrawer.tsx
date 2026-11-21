import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ResponsiveDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Multi-terminal adaptive detail drawer:
 * - Desktop / Tablet (>= md): Right-hand slide-over panel leaving list visible on the left.
 * - Mobile (< md): Rounded-top bottom sheet with grab handle and safe-area footer.
 */
export function ResponsiveDrawer({
  open,
  onClose,
  title,
  subtitle,
  widthClass = 'md:w-[560px]',
  footer,
  children,
}: ResponsiveDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end pointer-events-none">
      {/* Backdrop: dim overlay on mobile bottom-sheet; on desktop (>= md), leave left table interactive for continuous row switching */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/55 md:hidden pointer-events-auto transition-opacity duration-150"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 pointer-events-auto flex flex-col w-full ${widthClass} max-w-full max-h-[90dvh] md:max-h-none md:h-full rounded-t-2xl md:rounded-none border-t md:border-t-0 md:border-l border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] shadow-2xl transition-transform duration-200`}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden shrink-0">
          <div className="h-1 w-10 rounded-full bg-[var(--xq-border-strong)]" />
        </div>

        <header className="flex items-start justify-between gap-3 border-b border-[var(--xq-border)] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--xq-text-primary)] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 font-mono-num text-[12px] text-[var(--xq-text-muted)] truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-lg text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {children}
        </div>

        {footer && (
          <div className="border-t border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 sm:px-5 py-3 pb-safe shrink-0">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
}
