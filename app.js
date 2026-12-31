import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';

const $ = (id) => document.getElementById(id);
const API_URL = 'https://lichess.org/api/puzzle/next?angle=mateIn1';
const PIECES = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};
let loading = false;

function setStatus(message, isError = false) {
  $('status').classList.toggle('error', isError);
  $('status-text').textContent = message;
}

function uciOf(move) {
  return `${move.from}${move.to}${move.promotion || ''}`;
}

function parseUci(uci) {
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    throw new Error(`Lichess supplied an invalid UCI move: ${String(uci)}`);
  }
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci[4] ? { promotion: uci[4] } : {}) };
}

/*
 * Display-position reconstruction:
 * Lichess puzzle FEN is the position BEFORE the source game's setup move.
 * The board shown to the solver is after that move. We reconstruct that
 * position from the source PGN first, locating the exact lastMove near
 * initialPly. This is a display-only path: solution[] is never read here.
 */
function positionFromPgn(gameData, puzzleData) {
  if (!gameData || typeof gameData.pgn !== 'string' || !gameData.pgn.trim()) {
    throw new Error('The Lichess response did not include the source game PGN.');
  }
  const source = new Chess();
  source.loadPgn(gameData.pgn);
  const history = source.history({ verbose: true });
  const targetUci = puzzleData.lastMove;
  const expected = Number.isInteger(puzzleData.initialPly) ? puzzleData.initialPly - 1 : -1;
  const candidates = [];
  history.forEach((move, index) => {
    if (uciOf(move) === targetUci) candidates.push(index);
  });
  if (!candidates.length) {
    throw new Error(`Could not locate Lichess setup move ${targetUci} in its source PGN.`);
  }
  candidates.sort((a, b) => {
    const da = expected < 0 ? a : Math.min(Math.abs(a - expected), Math.abs(a - (expected + 1)));
    const db = expected < 0 ? b : Math.min(Math.abs(b - expected), Math.abs(b - (expected + 1)));
    return da - db;
  });
  const setupIndex = candidates[0];
  const display = new Chess();
  for (let i = 0; i <= setupIndex; i++) {
    const replayed = display.move(history[i].san);
    if (!replayed) throw new Error(`Could not replay source game at move ${i + 1}.`);
  }
  return { chess: display, source: `Source PGN replay · ply ${setupIndex + 1}` };
}

function positionFromFenAndLastMove(puzzleData) {
  if (typeof puzzleData.fen !== 'string' || !puzzleData.fen.trim()) {
    throw new Error('The Lichess response did not include a puzzle FEN.');
  }
  const display = new Chess(puzzleData.fen);
  const move = display.move(parseUci(puzzleData.lastMove));
  if (!move) throw new Error(`Setup move ${puzzleData.lastMove} is not legal from the supplied FEN.`);
  return { chess: display, source: 'Puzzle FEN + setup move' };
}

function buildDisplayPosition(data) {
  const puzzle = data?.puzzle;
  const sourceGame = data?.game;
  if (!puzzle || typeof puzzle.id !== 'string') throw new Error('Lichess response is missing the puzzle ID.');
  if (typeof puzzle.lastMove !== 'string') throw new Error('Lichess response is missing lastMove.');

  // Prefer replaying the actual source game: this avoids ambiguity about
  // whether a response FEN is before or after the setup move.
  try {
    return { ...positionFromPgn(sourceGame, puzzle), puzzle };
  } catch (pgnError) {
    // Fallback follows Lichess's published puzzle-database convention.
    try {
      return { ...positionFromFenAndLastMove(puzzle), puzzle };
    } catch (fenError) {
      throw new Error(`Could not reconstruct the display position. PGN: ${pgnError.message} FEN: ${fenError.message}`);
    }
  }
}

function renderBoard(chess) {
  const boardEl = $('board');
  boardEl.replaceChildren();
  const orientation = chess.turn();
  const rows = chess.board();
  const visualRows = orientation === 'w'
    ? rows.map((row, r) => row.map((piece, f) => ({ piece, square: 'abcdefgh'[f] + (8 - r) })))
    : rows.slice().reverse().map((row) => row.slice().reverse()).map((row, r) => row.map((piece, f) => ({ piece, square: 'hgfedcba'[f] + (r + 1) })));

  visualRows.forEach((row, rankIndex) => row.forEach(({ piece, square }, fileIndex) => {
    const cell = document.createElement('div');
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    cell.className = `square ${(file + rank) % 2 === 0 ? 'light' : 'dark'}`;
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-label', `${square}${piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ' empty'}`);
    if (piece) {
      const glyph = document.createElement('span');
      glyph.className = `piece ${piece.color === 'w' ? 'white' : 'black'}`;
      glyph.textContent = PIECES[piece.color][piece.type];
      cell.append(glyph);
    }
    if (fileIndex === 0) {
      const rankLabel = document.createElement('span');
      rankLabel.className = 'coord rank';
      rankLabel.textContent = String(rank);
      cell.append(rankLabel);
    }
    if (rankIndex === 7) {
      const fileLabel = document.createElement('span');
      fileLabel.className = 'coord file';
      fileLabel.textContent = square[0];
      cell.append(fileLabel);
    }
    boardEl.append(cell);
  }));
}

async function fetchPuzzle() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(API_URL, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal
    });
    if (response.status === 429) throw new Error('Lichess rate limit reached. Wait a little and retry.');
    if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}.`);
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Lichess request timed out. Please retry.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadPuzzle() {
  if (loading) return;
  loading = true;
  $('load-button').disabled = true;
  $('load-button').textContent = 'Loading puzzle…';
  $('board-frame').hidden = true;
  $('turn-row').hidden = true;
  $('details').hidden = true;
  $('placeholder').hidden = false;
  $('placeholder').querySelector('h2').textContent = 'Loading from Lichess';
  $('placeholder').querySelector('p').textContent = 'Fetching the source game and reconstructing the exact position. No solution moves are being checked.';
  setStatus('Requesting one public Lichess Mate in 1 puzzle…');

  try {
    const data = await fetchPuzzle();
    const result = buildDisplayPosition(data);
    const chess = result.chess;
    renderBoard(chess);

    $('puzzle-title').textContent = 'Mate in 1 · position loaded';
    $('rating').textContent = Number.isFinite(result.puzzle.rating) ? `${result.puzzle.rating} RATING` : 'RATING —';
    $('turn-label').textContent = chess.turn() === 'w' ? 'White to move' : 'Black to move';
    $('orientation-label').textContent = chess.turn() === 'w' ? 'White at bottom' : 'Black at bottom';
    $('puzzle-id').textContent = result.puzzle.id;
    $('position-source').textContent = result.source;
    $('fen-text').textContent = chess.fen();
    $('board-frame').hidden = false;
    $('turn-row').hidden = false;
    $('details').hidden = false;
    $('placeholder').hidden = true;
    setStatus('Puzzle position displayed. No answer was played or validated.', false);
    $('load-button').textContent = 'Load another puzzle';
  } catch (error) {
    $('placeholder').hidden = false;
    $('placeholder').querySelector('h2').textContent = 'Could not display a puzzle';
    $('placeholder').querySelector('p').textContent = 'No moves were played. Check the error below, then retry.';
    setStatus(`Puzzle display failed: ${error.message}`, true);
    $('load-button').textContent = 'Retry loading puzzle';
  } finally {
    loading = false;
    $('load-button').disabled = false;
  }
}

$('load-button').addEventListener('click', loadPuzzle);
