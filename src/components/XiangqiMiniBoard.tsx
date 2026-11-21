import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RotateCw,
} from 'lucide-react';
import { PIECE_LABELS, parseXiangqiGame } from '../lib/xiangqiPgn';

interface XiangqiMiniBoardProps {
  pgn?: string;
  fen?: string;
  moves?: string[];
  redFallback?: string;
  blackFallback?: string;
}

export function XiangqiMiniBoard({
  pgn,
  fen,
  moves,
  redFallback,
  blackFallback,
}: XiangqiMiniBoardProps) {
  const parsed = useMemo(() => parseXiangqiGame({ pgn, fen, moves }), [pgn, fen, moves]);
  const [stepIdx, setStepIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Reset ply cursor when switching to a different game record
  useEffect(() => {
    setStepIdx(0);
  }, [pgn, fen, moves]);

  // Support Left / Right / Home / End keyboard navigation while inspecting a game
  useEffect(() => {
    const total = parsed.steps.length;
    if (total === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, Math.min(i, total) - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStepIdx((i) => Math.min(total, i + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setStepIdx(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setStepIdx(total);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [parsed.steps.length]);

  const clampedIdx = Math.min(stepIdx, parsed.steps.length);
  const currentStep = clampedIdx > 0 ? parsed.steps[clampedIdx - 1] : null;
  const board = currentStep ? currentStep.board : parsed.initialBoard;

  const redName = parsed.headers.Red || redFallback || '红方';
  const blackName = parsed.headers.Black || blackFallback || '黑方';
  const result = parsed.headers.Result || '';

  // SVG layout constants (9 cols x 10 rows)
  const padX = 24;
  const padY = 24;
  const cell = 32;
  const boardW = cell * 8;
  const boardH = cell * 9;
  const svgW = boardW + padX * 2;
  const svgH = boardH + padY * 2;

  const toVisual = (row: number, col: number) => {
    const vRow = flipped ? 9 - row : row;
    const vCol = flipped ? 8 - col : col;
    return {
      x: padX + vCol * cell,
      y: padY + vRow * cell,
    };
  };

  return (
    <div
      data-testid="xiangqi-mini-board"
      className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3.5"
    >
      {/* Match header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--xq-border)] text-[12px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-[var(--xq-crimson)] truncate">红 · {redName}</span>
          <span className="text-[var(--xq-text-muted)]">对</span>
          <span className="font-semibold text-[var(--xq-text-primary)] truncate">黑 · {blackName}</span>
          {result && (
            <>
              <span className="text-[var(--xq-text-muted)]">·</span>
              <span className="font-mono-num text-[var(--xq-text-secondary)]">{result}</span>
            </>
          )}
        </div>
        <div className="font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
          第 {clampedIdx} / {parsed.steps.length} 步
          {currentStep && (
            <span className="ml-2 font-semibold text-[var(--xq-accent)]">
              {currentStep.label}
            </span>
          )}
        </div>
      </div>

      {!parsed.valid && parsed.error && (
        <div className="mt-2.5 flex items-start gap-2 rounded-md border border-[var(--xq-amber)]/40 bg-[var(--xq-amber-soft)] px-3 py-2 text-[12px] text-[var(--xq-amber)]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{parsed.error}</span>
        </div>
      )}

      {/* Board + Move list responsive container */}
      <div className="mt-3 flex flex-col sm:flex-row items-center sm:items-start gap-4">
        <div className="w-full max-w-[296px] shrink-0 mx-auto sm:mx-0">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-auto select-none rounded-md border border-[var(--xq-border-strong)]"
            role="img"
            aria-label={`象棋局面第 ${clampedIdx} 步`}
          >
            {/* Warm wood-parchment board surface */}
            <rect
              x="0"
              y="0"
              width={svgW}
              height={svgH}
              fill="#d8bc8b"
            />
            <rect
              x={padX - 5}
              y={padY - 5}
              width={boardW + 10}
              height={boardH + 10}
              fill="none"
              stroke="#5c4226"
              strokeWidth="1.6"
            />

            {/* Horizontal grid lines */}
            {Array.from({ length: 10 }, (_, r) => (
              <line
                key={`h-${r}`}
                x1={padX}
                y1={padY + r * cell}
                x2={padX + boardW}
                y2={padY + r * cell}
                stroke="#6b4e2e"
                strokeWidth="1"
              />
            ))}

            {/* Vertical grid lines (split across river except outer edges) */}
            {Array.from({ length: 9 }, (_, c) => {
              const x = padX + c * cell;
              if (c === 0 || c === 8) {
                return (
                  <line
                    key={`v-${c}`}
                    x1={x}
                    y1={padY}
                    x2={x}
                    y2={padY + boardH}
                    stroke="#6b4e2e"
                    strokeWidth="1"
                  />
                );
              }
              return (
                <g key={`v-${c}`}>
                  <line
                    x1={x}
                    y1={padY}
                    x2={x}
                    y2={padY + 4 * cell}
                    stroke="#6b4e2e"
                    strokeWidth="1"
                  />
                  <line
                    x1={x}
                    y1={padY + 5 * cell}
                    x2={x}
                    y2={padY + boardH}
                    stroke="#6b4e2e"
                    strokeWidth="1"
                  />
                </g>
              );
            })}

            {/* Palace diagonals */}
            <line x1={padX + 3 * cell} y1={padY} x2={padX + 5 * cell} y2={padY + 2 * cell} stroke="#6b4e2e" strokeWidth="1" />
            <line x1={padX + 5 * cell} y1={padY} x2={padX + 3 * cell} y2={padY + 2 * cell} stroke="#6b4e2e" strokeWidth="1" />
            <line x1={padX + 3 * cell} y1={padY + 7 * cell} x2={padX + 5 * cell} y2={padY + 9 * cell} stroke="#6b4e2e" strokeWidth="1" />
            <line x1={padX + 5 * cell} y1={padY + 7 * cell} x2={padX + 3 * cell} y2={padY + 9 * cell} stroke="#6b4e2e" strokeWidth="1" />

            {/* Chu He Han Jie river text */}
            <text
              x={padX + 2 * cell}
              y={padY + 4.5 * cell + 5}
              textAnchor="middle"
              fill="#6b4e2e"
              fontSize="13"
              fontFamily='"Songti SC", "STSong", "SimSun", "KaiTi", serif'
              opacity="0.85"
            >
              楚河
            </text>
            <text
              x={padX + 6 * cell}
              y={padY + 4.5 * cell + 5}
              textAnchor="middle"
              fill="#6b4e2e"
              fontSize="13"
              fontFamily='"Songti SC", "STSong", "SimSun", "KaiTi", serif'
              opacity="0.85"
            >
              汉界
            </text>

            {/* Last move highlight markers */}
            {currentStep && (() => {
              const f = toVisual(currentStep.from.row, currentStep.from.col);
              const t = toVisual(currentStep.to.row, currentStep.to.col);
              return (
                <g>
                  <circle
                    cx={f.x}
                    cy={f.y}
                    r="11"
                    fill="rgba(200, 147, 55, 0.25)"
                    stroke="#a66e17"
                    strokeWidth="1.5"
                    strokeDasharray="3 2"
                  />
                  <circle
                    cx={t.x}
                    cy={t.y}
                    r="14.5"
                    fill="none"
                    stroke="#1e7d5c"
                    strokeWidth="2"
                  />
                </g>
              );
            })()}

            {/* Pieces */}
            {board.map((rowArr, r) =>
              rowArr.map((code, c) => {
                if (!code) return null;
                const info = PIECE_LABELS[code];
                if (!info) return null;
                const pos = toVisual(r, c);
                const isRed = info.side === 'red';
                return (
                  <g key={`${r}-${c}`}>
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r="12.8"
                      fill="#f8efe0"
                      stroke={isRed ? '#a82924' : '#232426'}
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r="10.4"
                      fill="none"
                      stroke={isRed ? '#a82924' : '#232426'}
                      strokeWidth="0.6"
                      opacity="0.5"
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 4.5}
                      textAnchor="middle"
                      fontSize="13.5"
                      fontWeight="700"
                      fontFamily='"Songti SC", "STSong", "SimSun", "KaiTi", serif'
                      fill={isRed ? '#a82924' : '#1e2022'}
                    >
                      {info.char}
                    </text>
                  </g>
                );
              }),
            )}
          </svg>
        </div>

        {/* Step playback & notation list */}
        <div className="flex-1 w-full min-w-0 flex flex-col gap-3">
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => setStepIdx(0)}
              disabled={clampedIdx === 0}
              aria-label="回到开局"
              title="回到开局"
              className="flex min-h-[40px] items-center justify-center rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors"
            >
              <ChevronsLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              disabled={clampedIdx === 0}
              aria-label="上一步"
              title="上一步"
              className="flex min-h-[40px] items-center justify-center rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(parsed.steps.length, i + 1))}
              disabled={clampedIdx >= parsed.steps.length}
              aria-label="下一步"
              title="下一步"
              className="flex min-h-[40px] items-center justify-center rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx(parsed.steps.length)}
              disabled={clampedIdx >= parsed.steps.length}
              aria-label="跳至末局"
              title="跳至末局"
              className="flex min-h-[40px] items-center justify-center rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 transition-colors"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              aria-label="翻转棋盘视角"
              title="翻转棋盘视角"
              className={`flex min-h-[40px] items-center justify-center rounded-md border transition-colors ${
                flipped
                  ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                  : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]'
              }`}
            >
              <RotateCw className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-2 max-h-[210px] overflow-y-auto">
            {parsed.steps.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-[var(--xq-text-muted)]">
                暂无可步进着法记录
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1">
                {parsed.steps.map((s, idx) => {
                  const active = clampedIdx === idx + 1;
                  const moveNo = Math.floor(idx / 2) + 1;
                  const isRed = idx % 2 === 0;
                  return (
                    <button
                      key={s.ply}
                      type="button"
                      onClick={() => setStepIdx(idx + 1)}
                      className={`flex items-center justify-between rounded px-2 py-1.5 text-left text-[12px] transition-colors ${
                        active
                          ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-semibold'
                          : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)]'
                      }`}
                    >
                      <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)] mr-1.5">
                        {isRed ? `${moveNo}.` : '...'}
                      </span>
                      <span className="truncate flex-1">{s.label}</span>
                      <span className="font-mono-num text-[10px] text-[var(--xq-text-muted)] ml-1">
                        {s.ucci}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
