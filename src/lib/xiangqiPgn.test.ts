import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_XIANGQI_FEN,
  applyUcciMove,
  parseFenToBoard,
  parseXiangqiGame,
} from './xiangqiPgn';

test('parseFenToBoard parses standard initial Xiangqi board', () => {
  const board = parseFenToBoard(INITIAL_XIANGQI_FEN);
  assert.ok(board);
  assert.equal(board.length, 10);
  assert.equal(board[0].length, 9);
  assert.equal(board[0][4], 'k'); // black general at e9
  assert.equal(board[9][4], 'K'); // red general at e0
  assert.equal(board[7][7], 'C'); // red right cannon at h2
  assert.equal(board[2][1], 'c'); // black cannon at b7
});

test('applyUcciMove moves cannon from h2 to e2 cleanly', () => {
  const board = parseFenToBoard(INITIAL_XIANGQI_FEN)!;
  const res = applyUcciMove(board, 'h2e2');
  assert.ok(res);
  assert.equal(res.nextBoard[7][7], null);
  assert.equal(res.nextBoard[7][4], 'C');
  assert.equal(res.captured, null);
});

test('parseXiangqiGame parses PGN headers and step-by-step moves', () => {
  const pgn = `[Event "象棋X 个人复盘"]
[Red "清风弈客"]
[Black "玄冥棋士"]
[Result "1-0"]

1. h2e2 {炮二平五} h9g7 {马8进7}
2. h0g2 {马二进三} i9h9 {车9平8}`;

  const parsed = parseXiangqiGame({ pgn });
  assert.equal(parsed.valid, true);
  assert.equal(parsed.headers.Red, '清风弈客');
  assert.equal(parsed.headers.Black, '玄冥棋士');
  assert.equal(parsed.steps.length, 4);
  assert.equal(parsed.steps[0].label, '炮二平五');
  assert.equal(parsed.steps[0].board[7][4], 'C');
  assert.equal(parsed.steps[3].label, '车9平8');
  assert.equal(parsed.steps[3].board[0][7], 'r');
});

test('parseXiangqiGame gracefully reports malformed FEN without throwing', () => {
  const parsed = parseXiangqiGame({
    fen: 'invalid-fen-string',
    pgn: '1. h2e2',
  });
  assert.equal(parsed.valid, false);
  assert.ok(parsed.error);
  assert.equal(parsed.steps.length, 0);
});
