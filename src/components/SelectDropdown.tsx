import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import {
  computeDropdownPlacement,
  findBoundaryEnabledOptionIndex,
  findNextEnabledOptionIndex,
  type DropdownPlacementResult,
} from '../lib/dropdownUtils';

export type SelectBadgeTone = 'muted' | 'accent' | 'jade' | 'amber' | 'crimson';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  badgeText?: string;
  badgeTone?: SelectBadgeTone;
  disabled?: boolean;
}

export interface SelectDropdownProps<T extends string = string> {
  id?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  leadingIcon?: ReactNode;
  align?: 'left' | 'right';
  minMenuWidth?: number;
  emptyText?: string;
}

const BADGE_TONE_CLASS: Record<SelectBadgeTone, string> = {
  muted: 'text-[var(--xq-text-muted)]',
  accent: 'text-[var(--xq-accent)]',
  jade: 'text-[var(--xq-jade)]',
  amber: 'text-[var(--xq-amber)]',
  crimson: 'text-[var(--xq-crimson)]',
};

export function SelectDropdown<T extends string = string>({
  id,
  value,
  options,
  onChange,
  placeholder = '请选择...',
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  className = '',
  triggerClassName = '',
  menuClassName = '',
  leadingIcon,
  align = 'left',
  minMenuWidth = 0,
  emptyText = '暂无可选项',
}: SelectDropdownProps<T>) {
  const generatedId = useId();
  const listboxId = `${generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<DropdownPlacementResult | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPlacement(
      computeDropdownPlacement({
        triggerRect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          width: rect.width,
        },
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
        },
        align,
        minMenuWidth,
      }),
    );
  }, [align, minMenuWidth]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, options.length]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleWindowResize = () => updatePosition();

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const openMenuWithIndex = (preferredIdx?: number) => {
    if (disabled) return;
    const fallbackIdx =
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : findBoundaryEnabledOptionIndex(options, 'first');
    setActiveIndex(
      preferredIdx !== undefined && preferredIdx >= 0 ? preferredIdx : fallbackIdx,
    );
    updatePosition();
    setOpen(true);
  };

  const commitOption = (idx: number) => {
    const opt = options[idx];
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenuWithIndex();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const idx =
          selectedIndex >= 0 && !options[selectedIndex]?.disabled
            ? selectedIndex
            : findBoundaryEnabledOptionIndex(options, 'last');
        openMenuWithIndex(idx);
      }
      return;
    }

    switch (e.key) {
      case 'Escape': {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        break;
      }
      case 'Tab': {
        setOpen(false);
        break;
      }
      case 'ArrowDown': {
        e.preventDefault();
        setActiveIndex((prev) => findNextEnabledOptionIndex(options, prev, 1));
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        setActiveIndex((prev) => findNextEnabledOptionIndex(options, prev, -1));
        break;
      }
      case 'Home': {
        e.preventDefault();
        setActiveIndex(findBoundaryEnabledOptionIndex(options, 'first'));
        break;
      }
      case 'End': {
        e.preventDefault();
        setActiveIndex(findBoundaryEnabledOptionIndex(options, 'last'));
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        if (activeIndex >= 0) {
          commitOption(activeIndex);
        } else {
          setOpen(false);
        }
        break;
      }
      default: {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const needle = e.key.toLowerCase();
          const len = options.length;
          for (let offset = 1; offset <= len; offset++) {
            const idx = (Math.max(-1, activeIndex) + offset) % len;
            const opt = options[idx];
            if (!opt.disabled && opt.label.toLowerCase().startsWith(needle)) {
              setActiveIndex(idx);
              break;
            }
          }
        }
      }
    }
  };

  const activeDescendantId =
    open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            openMenuWithIndex();
          }
        }}
        onKeyDown={handleKeyDown}
        className={`group flex w-full min-h-[42px] md:min-h-[38px] items-center justify-between gap-2.5 rounded-lg border px-3 py-1.5 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--xq-accent)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
          open
            ? 'border-[var(--xq-accent)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] ring-2 ring-[var(--xq-accent-soft)]'
            : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] hover:border-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-surface)]/70'
        } ${triggerClassName}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {leadingIcon && (
            <span className="shrink-0 text-[var(--xq-text-muted)]" aria-hidden="true">
              {leadingIcon}
            </span>
          )}
          {selectedOption ? (
            <span className="flex min-w-0 flex-1 items-baseline gap-2 truncate">
              <span className="truncate font-medium text-[var(--xq-text-primary)]">
                {selectedOption.label}
              </span>
              {selectedOption.badgeText && (
                <span
                  className={`font-mono-num shrink-0 text-[11px] ${
                    BADGE_TONE_CLASS[selectedOption.badgeTone || 'muted']
                  }`}
                >
                  {selectedOption.badgeText}
                </span>
              )}
            </span>
          ) : (
            <span className="truncate text-[var(--xq-text-muted)]">{placeholder}</span>
          )}
        </span>

        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-[var(--xq-text-muted)] transition-transform duration-150 group-hover:text-[var(--xq-text-primary)] ${
            open ? 'rotate-180 text-[var(--xq-accent)]' : ''
          }`}
        />
      </button>

      {open &&
        placement &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            style={{
              position: 'fixed',
              top: placement.top,
              bottom: placement.bottom,
              left: placement.left,
              minWidth: placement.minWidth,
              maxWidth: placement.maxWidth,
              maxHeight: placement.maxHeight,
              transformOrigin: placement.placement === 'top' ? 'bottom center' : 'top center',
            }}
            className={`xq-dropdown-enter z-[90] overflow-y-auto overscroll-contain scroll-py-1.5 rounded-xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-1.5 shadow-xl ${menuClassName}`}
          >
            {options.length === 0 ? (
              <div className="px-3 py-4 text-center text-[12px] text-[var(--xq-text-muted)]">
                {emptyText}
              </div>
            ) : (
              <div className="space-y-0.5">
                {options.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={opt.value || `__empty_${idx}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      id={`${listboxId}-opt-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => {
                        if (!opt.disabled) setActiveIndex(idx);
                      }}
                      onMouseDown={(e) => {
                        // Prevent trigger blur flicker before click commits
                        e.preventDefault();
                      }}
                      onClick={() => commitOption(idx)}
                      className={`flex w-full min-h-[40px] md:min-h-[36px] items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        isSelected
                          ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                          : isActive
                            ? 'bg-[var(--xq-bg-elevated)] text-[var(--xq-text-primary)]'
                            : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate ${
                            isSelected ? 'font-semibold text-[var(--xq-accent)]' : 'font-medium'
                          }`}
                        >
                          {opt.label}
                        </span>
                        {opt.description && (
                          <span className="font-mono-num block truncate text-[11px] text-[var(--xq-text-muted)] mt-0.5">
                            {opt.description}
                          </span>
                        )}
                      </span>

                      <span className="flex shrink-0 items-center gap-2">
                        {opt.badgeText && (
                          <span
                            className={`font-mono-num text-[11px] whitespace-nowrap ${
                              BADGE_TONE_CLASS[opt.badgeTone || 'muted']
                            }`}
                          >
                            {opt.badgeText}
                          </span>
                        )}
                        <Check
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 shrink-0 transition-opacity ${
                            isSelected
                              ? 'opacity-100 text-[var(--xq-accent)]'
                              : 'opacity-0'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
