export const INITIAL_XIANGQI_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

export interface BoardCoord {
  row: number; // 0..9 (0 = black top, 9 = red bottom)
  col: number; // 0..8 (0 = a / left, 8 = i / right)
}

export interface ParsedMoveStep {
  ply: number;
  ucci: string;
  label: string;
  from: BoardCoord;
  to: BoardCoord;
  captured: string | null;
  board: (string | null)[][];
}

export interface ParsedXiangqiGame {
  valid: boolean;
  error?: string;
  headers: Record<string, string>;
  initialBoard: (string | null)[][];
  steps: ParsedMoveStep[];
}

export const PIECE_LABELS: Record<string, { char: string; side: 'red' | 'black' }> = {
  R: { char: '车', side: 'red' },
  N: { char: '马', side: 'red' },
  B: { char: '相', side: 'red' },
  A: { char: '仕', side: 'red' },
  K: { char: '帅', side: 'red' },
  C: { char: '炮', side: 'red' },
  P: { char: '兵', side: 'red' },
  r: { char: '車', side: 'black' },
  n: { char: '馬', side: 'black' },
  b: { char: '象', side: 'black' },
  a: { char: '士', side: 'black' },
  k: { char: '将', side: 'black' },
  c: { char: '砲', side: 'black' },
  p: { char: '卒', side: 'black' },
};

export function cloneBoard(board: (string | null)[][]): (string | null)[][] {
  return board.map((row) => [...row]);
}

export function parseFenToBoard(fen: string): (string | null)[][] | null {
  const placement = fen.trim().split(/\s+/)[0];
  if (!placement) return null;
  const rows = placement.split('/');
  if (rows.length !== 10) return null;

  const board: (string | null)[][] = [];
  for (const rowStr of rows) {
    const row: (string | null)[] = [];
    for (const ch of rowStr) {
      if (ch >= '1' && ch <= '9') {
        const count = Number(ch);
        for (let i = 0; i < count; i++) row.push(null);
      } else if (PIECE_LABELS[ch]) {
        row.push(ch);
      } else {
        return null;
      }
    }
    if (row.length !== 9) return null;
    board.push(row);
  }
  return board;
}

/**
 * Parses a 4-char UCCI/ICCS coordinate move like "h2e2" or "b9c7".
 * Files a..i -> cols 0..8; ranks 0..9 -> row = 9 - rank.
 */
export function parseUcciCoord(move: string): { from: BoardCoord; to: BoardCoord } | null {
  const m = move.trim().toLowerCase();
  if (!/^[a-i][0-9][a-i][0-9]$/.test(m)) return null;
  const fromCol = m.charCodeAt(0) - 97;
  const fromRank = Number(m[1]);
  const toCol = m.charCodeAt(2) - 97;
  const toRank = Number(m[3]);
  return {
    from: { row: 9 - fromRank, col: fromCol },
    to: { row: 9 - toRank, col: toCol },
  };
}

export function applyUcciMove(
  board: (string | null)[][],
  ucci: string,
): {
  nextBoard: (string | null)[][];
  from: BoardCoord;
  to: BoardCoord;
  captured: string | null;
} | null {
  const parsed = parseUcciCoord(ucci);
  if (!parsed) return null;
  const { from, to } = parsed;
  const piece = board[from.row]?.[from.col];
  if (!piece) return null;
  const nextBoard = cloneBoard(board);
  const captured = nextBoard[to.row][to.col];
  nextBoard[to.row][to.col] = piece;
  nextBoard[from.row][from.col] = null;
  return { nextBoard, from, to, captured };
}

function parsePgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const regex = /\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pgn)) !== null) {
    headers[match[1]] = match[2];
  }
  return headers;
}

/**
 * Strips balanced PGN variation blocks `( ... )` outside `{ ... }` comments so
 * mainline replay does not accidentally splice variation moves onto the board.
 */
export function stripPgnVariations(body: string): string {
  let out = '';
  let commentDepth = 0;
  let varDepth = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (commentDepth > 0) {
      if (ch === '{') commentDepth += 1;
      else if (ch === '}') commentDepth -= 1;
      if (varDepth === 0) out += ch;
      continue;
    }
    if (ch === '{') {
      commentDepth = 1;
      if (varDepth === 0) out += ch;
      continue;
    }
    if (ch === '(') {
      varDepth += 1;
      continue;
    }
    if (ch === ')') {
      if (varDepth > 0) varDepth -= 1;
      continue;
    }
    if (varDepth === 0) out += ch;
  }
  return out;
}

/**
 * Extracts mainline move tokens from PGN body.
 * Supports UCCI tokens ("h2e2") optionally paired with inline Chinese notation comments "{炮二平五}".
 */
function extractMovesFromPgn(pgn: string): { ucci: string; label: string }[] {
  const withoutHeaders = pgn.replace(/\[[^\]]*\]/g, ' ').trim();
  if (!withoutHeaders) return [];
  const body = stripPgnVariations(withoutHeaders).trim();
  if (!body) return [];

  const tokens: { ucci: string; label: string }[] = [];
  const regex = /\b([a-i][0-9][a-i][0-9])\b(?:\s*\{([^}]+)\})?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    const ucci = match[1].toLowerCase();
    const label = match[2] ? match[2].trim() : ucci.toUpperCase();
    tokens.push({ ucci, label });
  }
  return tokens;
}

export function parseXiangqiGame(input: {
  pgn?: string;
  fen?: string;
  moves?: string[];
}): ParsedXiangqiGame {
  const pgnText = input.pgn || '';
  const headers = parsePgnHeaders(pgnText);
  const startFen = input.fen || headers.FEN || INITIAL_XIANGQI_FEN;
  const initialBoard = parseFenToBoard(startFen);

  if (!initialBoard) {
    return {
      valid: false,
      error: 'FEN 局面格式异常，无法解析为 9×10 标准象棋盘面',
      headers,
      initialBoard: parseFenToBoard(INITIAL_XIANGQI_FEN)!,
      steps: [],
    };
  }

  let movePairs = extractMovesFromPgn(pgnText);
  if (movePairs.length === 0 && Array.isArray(input.moves) && input.moves.length > 0) {
    movePairs = input.moves.map((m) => ({ ucci: m.toLowerCase(), label: m.toUpperCase() }));
  }

  const steps: ParsedMoveStep[] = [];
  let currentBoard = cloneBoard(initialBoard);

  for (let i = 0; i < movePairs.length; i++) {
    const { ucci, label } = movePairs[i];
    const applied = applyUcciMove(currentBoard, ucci);
    if (!applied) {
      return {
        valid: false,
        error: `第 ${i + 1} 步 (${label} / ${ucci}) 坐标越界或起始位无子，已保留前 ${steps.length} 步有效盘面`,
        headers,
        initialBoard,
        steps,
      };
    }
    currentBoard = applied.nextBoard;
    steps.push({
      ply: i + 1,
      ucci,
      label,
      from: applied.from,
      to: applied.to,
      captured: applied.captured,
      board: cloneBoard(currentBoard),
    });
  }

  return {
    valid: true,
    headers,
    initialBoard,
    steps,
  };
}
