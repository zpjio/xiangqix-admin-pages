import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyIccsSequenceToFen,
  evaluateSearchOutcome,
  isBlindfoldReadTarget,
  isEndgameDrawPuzzle,
  isMateGoalPuzzle,
  type AuditPuzzleTarget,
} from './wasmEngineAudit.ts';

test('applyIccsSequenceToFen moves pieces and flips side to move', () => {
  const start = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
  const after1 = applyIccsSequenceToFen(start, ['h2e2']);
  assert.equal(after1, 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR b - - 0 1');
  const after2 = applyIccsSequenceToFen(start, ['h2e2', 'h7e7']);
  assert.equal(after2, 'rnbakabnr/9/1c2c4/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR w - - 0 1');
});

test('isMateGoalPuzzle recognizes tactic encyclopedia and daily mate puzzles', () => {
  const base: AuditPuzzleTarget = {
    itemKey: 't1',
    title: '铁门栓',
    kind: 'tactic',
    fen: '3k5/4a4/3P5/9/2R6/9/9/4C4/9/4K4 w - - 0 1',
    solutionIccs: ['c5c9'],
  };
  assert.equal(isMateGoalPuzzle(base), true);
  assert.equal(isMateGoalPuzzle({ ...base, kind: 'tactic', meta: { verifyMode: 'tactic' } }), false);
  assert.equal(isMateGoalPuzzle({ ...base, kind: 'daily', meta: { verifyMode: 'mate' } }), true);
  assert.equal(isMateGoalPuzzle({ ...base, kind: 'daily', meta: { verifyMode: 'tactic' } }), false);
  assert.equal(isMateGoalPuzzle({ ...base, kind: 'gauntlet', meta: { verifyMode: 'mate' } }), true);
  assert.equal(isMateGoalPuzzle({ ...base, kind: 'gauntlet', meta: { verifyMode: 'tactic' } }), false);
});

test('endgame draw puzzle passes on 0 cp without weak_tactic_eval warning', () => {
  const puzzle: AuditPuzzleTarget = {
    itemKey: 'eg-draw-1',
    title: '单马巧守单车',
    kind: 'endgame',
    fen: '4k4/9/9/9/9/9/9/4N4/9/4K4 w - - 0 1',
    solutionIccs: ['e2d4'],
    meta: { goal: 'draw' },
  };
  assert.equal(isEndgameDrawPuzzle(puzzle), true);
  const report = evaluateSearchOutcome(puzzle, {
    ok: true,
    bestmove: 'e2d4',
    scoreCp: 0,
    mateIn: null,
    depth: 10,
    elapsedMs: 100,
    nnue: true,
    lines: [
      { multipv: 1, depth: 10, seldepth: 14, nodes: 10000, pv: ['e2d4'], scoreCp: 0, mateIn: null },
      { multipv: 2, depth: 10, seldepth: 14, nodes: 10000, pv: ['e2f4'], scoreCp: -260, mateIn: null },
    ],
  });
  assert.equal(report.severity, 'pass');
  assert.equal(report.issues.length, 0);
});

test('endgame draw puzzle flags endgame_draw_broken when expected move loses', () => {
  const puzzle: AuditPuzzleTarget = {
    itemKey: 'eg-draw-2',
    title: '守和失败样例',
    kind: 'endgame',
    fen: '4k4/9/9/9/9/9/9/4N4/9/4K4 w - - 0 1',
    solutionIccs: ['e2f4'],
    meta: { goalCode: 'draw' },
  };
  const report = evaluateSearchOutcome(puzzle, {
    ok: true,
    bestmove: 'e2d4',
    scoreCp: 0,
    mateIn: null,
    depth: 10,
    elapsedMs: 100,
    nnue: true,
    lines: [
      { multipv: 1, depth: 10, seldepth: 14, nodes: 10000, pv: ['e2d4'], scoreCp: 0, mateIn: null },
      { multipv: 2, depth: 10, seldepth: 14, nodes: 10000, pv: ['e2f4'], scoreCp: -220, mateIn: null },
    ],
  });
  assert.equal(report.severity, 'high');
  assert.ok(report.issues.some((i) => i.code === 'endgame_draw_broken'));
});

test('anti_trap warns when badMoveIccs is not meaningfully punished', () => {
  const puzzle: AuditPuzzleTarget = {
    itemKey: 'at-1',
    title: '伪陷阱样例',
    kind: 'anti_trap',
    fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
    solutionIccs: ['h2e2'],
    meta: { badMoveIccs: 'b2e2' },
  };
  const report = evaluateSearchOutcome(
    puzzle,
    {
      ok: true,
      bestmove: 'h2e2',
      scoreCp: 60,
      mateIn: null,
      depth: 10,
      elapsedMs: 100,
      nnue: true,
      lines: [
        { multipv: 1, depth: 10, seldepth: 14, nodes: 10000, pv: ['h2e2'], scoreCp: 60, mateIn: null },
        { multipv: 2, depth: 10, seldepth: 14, nodes: 10000, pv: ['b2e2'], scoreCp: 45, mateIn: null },
      ],
    },
    { badMoveScoreCp: 45, badMoveMateIn: null },
  );
  assert.equal(report.severity, 'warn');
  assert.ok(report.issues.some((i) => i.code === 'anti_trap_bad_move_not_punished'));
});

test('gauntlet anti_trap slot skips weak_tactic_eval warning', () => {
  const puzzle: AuditPuzzleTarget = {
    itemKey: 'g4-1',
    title: '反宫马阵 · 挺七兵活马',
    kind: 'gauntlet',
    fen: 'r1bakabr1/9/1cn3cn1/p3p1p1p/9/2p6/P1P1P1P1P/1CN1C1N2/9/R1BAKABR1 w - - 0 1',
    solutionIccs: ['c3c4'],
    meta: { verifyMode: 'tactic', slotType: 'anti_trap' },
  };
  const report = evaluateSearchOutcome(puzzle, {
    ok: true,
    bestmove: 'c3c4',
    scoreCp: 65,
    mateIn: null,
    depth: 10,
    elapsedMs: 100,
    nnue: true,
    lines: [
      { multipv: 1, depth: 10, seldepth: 14, nodes: 10000, pv: ['c3c4'], scoreCp: 65, mateIn: null },
      { multipv: 2, depth: 10, seldepth: 14, nodes: 10000, pv: ['i3i4'], scoreCp: 10, mateIn: null },
    ],
  });
  assert.equal(report.severity, 'pass');
});

test('isBlindfoldReadTarget detects read-target and empty-solution blindfold drills', () => {
  const bf: AuditPuzzleTarget = {
    itemKey: 'bf-1',
    title: '盲棋认子',
    kind: 'blindfold',
    fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
    solutionIccs: [],
    meta: { mode: 'read-target', sequenceIccs: ['h2e2', 'h7e7'] },
  };
  assert.equal(isBlindfoldReadTarget(bf), true);
});

test('endgame draw puzzle avoids best_move_differs when expected move holds draw within 50 cp', () => {
  const puzzle: AuditPuzzleTarget = {
    itemKey: 'eg-draw-3',
    title: '双守和通道',
    kind: 'endgame',
    fen: '4k4/9/9/9/9/9/9/4N4/9/4K4 w - - 0 1',
    solutionIccs: ['e2f4'],
    meta: { goal: 'draw' },
  };
  const report = evaluateSearchOutcome(puzzle, {
    ok: true,
    bestmove: 'e2d4',
    scoreCp: 0,
    mateIn: null,
    depth: 10,
    elapsedMs: 100,
    nnue: true,
    lines: [
      { multipv: 1, depth: 10, seldepth: 14, nodes: 10000, pv: ['e2d4'], scoreCp: 0, mateIn: null },
      { multipv: 2, depth: 10, seldepth: 14, nodes: 10000, pv: ['e2f4'], scoreCp: -30, mateIn: null },
    ],
  });
  assert.equal(report.severity, 'pass');
});

test('anti_trap passes when badMoveIccs is decisively punished', () => {
  const puzzle: AuditPuzzleTarget = {
    itemKey: 'at-2',
    title: '有效陷阱样例',
    kind: 'anti_trap',
    fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
    solutionIccs: ['h2e2'],
    meta: { badMoveIccs: 'b2e2' },
  };
  const report = evaluateSearchOutcome(
    puzzle,
    {
      ok: true,
      bestmove: 'h2e2',
      scoreCp: 60,
      mateIn: null,
      depth: 10,
      elapsedMs: 100,
      nnue: true,
      lines: [
        { multipv: 1, depth: 10, seldepth: 14, nodes: 10000, pv: ['h2e2'], scoreCp: 60, mateIn: null },
      ],
    },
    { badMoveScoreCp: -240, badMoveMateIn: null },
  );
  assert.equal(report.severity, 'pass');
});
