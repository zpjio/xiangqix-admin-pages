export interface DropdownOptionLike {
  label: string;
  disabled?: boolean;
}

export interface DropdownPlacementInput {
  triggerRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
  };
  viewport: {
    width: number;
    height: number;
  };
  align?: 'left' | 'right';
  minMenuWidth?: number;
  preferredMaxHeight?: number;
  gap?: number;
  edgePadding?: number;
}

export interface DropdownPlacementResult {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function findNextEnabledOptionIndex(
  options: readonly DropdownOptionLike[],
  currentIndex: number,
  direction: 1 | -1,
): number {
  const len = options.length;
  if (len === 0) return -1;

  const start = currentIndex >= 0 && currentIndex < len ? currentIndex : direction === 1 ? -1 : 0;
  for (let step = 1; step <= len; step++) {
    const idx = (start + direction * step + len) % len;
    if (!options[idx]?.disabled) {
      return idx;
    }
  }
  return -1;
}

export function findBoundaryEnabledOptionIndex(
  options: readonly DropdownOptionLike[],
  edge: 'first' | 'last',
): number {
  if (options.length === 0) return -1;
  if (edge === 'first') {
    return options.findIndex((o) => !o.disabled);
  }
  for (let i = options.length - 1; i >= 0; i--) {
    if (!options[i]?.disabled) return i;
  }
  return -1;
}

export function computeDropdownPlacement(input: DropdownPlacementInput): DropdownPlacementResult {
  const {
    triggerRect,
    viewport,
    align = 'left',
    minMenuWidth = 0,
    preferredMaxHeight = 340,
    gap = 6,
    edgePadding = 12,
  } = input;

  const maxWidth = Math.max(160, viewport.width - edgePadding * 2);
  const minWidth = Math.min(Math.max(triggerRect.width, minMenuWidth), maxWidth);

  const spaceBelow = viewport.height - triggerRect.bottom - edgePadding - gap;
  const spaceAbove = triggerRect.top - edgePadding - gap;

  const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
  const placement: 'bottom' | 'top' = openUpward ? 'top' : 'bottom';
  const availableVertical = openUpward ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(120, Math.min(preferredMaxHeight, availableVertical));

  let left: number;
  if (align === 'right') {
    left = triggerRect.right - minWidth;
  } else {
    left = triggerRect.left;
  }
  left = Math.max(edgePadding, Math.min(left, viewport.width - minWidth - edgePadding));

  if (openUpward) {
    return {
      bottom: Math.max(edgePadding, viewport.height - triggerRect.top + gap),
      left,
      minWidth,
      maxWidth,
      maxHeight,
      placement,
    };
  }

  return {
    top: Math.max(edgePadding, triggerRect.bottom + gap),
    left,
    minWidth,
    maxWidth,
    maxHeight,
    placement,
  };
}
