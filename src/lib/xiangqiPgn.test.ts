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

test('parseXiangqiGame replays branched PGN mainline without splicing variations', () => {
  const pgn = `[Title "中炮过河车对屏风马 · 锦标赛三大主流变例"]
[Event "锦标赛主武器"]
[Red "执红专修"]
[Black "应对变例"]
[Result "*"]
1. h2e2 {当头炮直指中卒 (主变)} h9g7 2. h0g2 i9h9 3. i0h0 b9c7 4. c3c4 {挺七兵活通马路} g6g5 (4... c6c5 {分支一：黑方改挺3卒} 5. h0h6 c7d5 6. h6g6 c9e7 7. b0c2) 5. h0h6 {红车果断过河} h7i7 (5... g7f5 {分支二：右马盘河} 6. b0c2 c9e7 7. b2a2 a9b9 8. a0b0) 6. h6g6 i7i8 7. b0c2 c9e7 8. a0b0 *`;

  const parsed = parseXiangqiGame({ pgn });
  assert.equal(parsed.valid, true);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.steps.length, 15);
  assert.equal(parsed.steps[0].label, '当头炮直指中卒 (主变)');
  assert.equal(parsed.steps[14].ucci, 'a0b0');
});
