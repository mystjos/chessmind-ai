// ChessMind AI v0.6.1 — robust startup + 100 Mate in 1 challenge
// The Start button is wired before the chess engine is downloaded.
// The board is built from the source PGN at puzzle.initialPly; the answer is never auto-played.

const $ = (id) => document.getElementById(id);
const API_URL = 'https://lichess.org/api/puzzle/next?angle=mateIn1';
const TARGET = 100;
const STORAGE_KEY = 'chessmind-mate-in-1-v061-solved';
const PIECES = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};
const CHESS_MODULE_URLS = [
  'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm',
  'https://esm.sh/chess.js@1.4.0'
];

let ChessClass = null;
let chessLoadPromise = null;
let loading = false;
let active = false;
let currentPuzzle = null;
let game = null;
let selectedSquare = null;
let legalMoves = [];
let solvedIds = loadSolvedIds();
let seenThisRun = new Set();
let advanceTimer = null;
let advanceScheduled = false;

function loadSolvedIds() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? [...new Set(value.filter(x => typeof x === 'string'))] : [];
  } catch { return []; }
}
function saveSolvedIds() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(solvedIds)); }
  catch { setStatus('Progress cannot be saved in this browser, but this session can continue.', 'info'); }
}
function updateProgress() {
  const count = Math.min(TARGET, solvedIds.length);
  const percent = Math.round(count / TARGET * 100);
  $('solved-count').textContent = count;
  $('progress-percent').textContent = `${percent}%`;
  $('progress-fill').style.width = `${percent}%`;
  $('progress-note').textContent = count >= TARGET
    ? 'Congratulations! You completed all 100 different puzzles.'
    : 'Your solved puzzle IDs are saved in this browser.';
}
function setStatus(message, type = 'normal') {
  const el = $('status');
  if (!el) return;
  el.classList.remove('error', 'success', 'info');
  if (type !== 'normal') el.classList.add(type);
  $('status-text').textContent = message;
}
function showPlaceholder(title, message) {
  $('placeholder').hidden = false;
  $('placeholder-title').textContent = title;
  $('placeholder-text').textContent = message;
  $('board-frame').hidden = true;
  $('turn-row').hidden = true;
  $('puzzle-meta').hidden = true;
}
function setStartButton(label, disabled = false) {
  $('start-button').textContent = label;
  $('start-button').disabled = disabled;
}
async function ensureChessEngine() {
  if (ChessClass) return ChessClass;
  if (chessLoadPromise) return chessLoadPromise;
  chessLoadPromise = (async () => {
    let lastError;
    for (const url of CHESS_MODULE_URLS) {
      try {
        const mod = await import(url);
        const Candidate = mod.Chess || mod.default?.Chess || mod.default;
        if (typeof Candidate !== 'function') throw new Error('Chess engine module loaded but did not export Chess.');
        ChessClass = Candidate;
        return ChessClass;
      } catch (error) { lastError = error; }
    }
    throw new Error(`Could not load the chess engine from either CDN. Check your internet connection or content blocker. ${lastError?.message || ''}`);
  })();
  try { return await chessLoadPromise; }
  finally { if (!ChessClass) chessLoadPromise = null; }
}
function newChess(fen) { return fen ? new ChessClass(fen) : new ChessClass(); }
function uciOf(move) { return `${move.from}${move.to}${move.promotion || ''}`; }
function parseUci(uci) {
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))
    throw new Error(`Invalid setup move returned by Lichess: ${String(uci)}`);
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci[4] ? { promotion: uci[4] } : {}) };
}

// Lichess gives the position before the puzzle's setup move in game.pgn.
// initialPly counts plies already played; replay exactly that many plies.
function positionFromPgn(gameData, puzzleData) {
  if (!gameData || typeof gameData.pgn !== 'string' || !gameData.pgn.trim())
    throw new Error('Lichess response did not include the source game PGN.');
  const source = newChess();
  source.loadPgn(gameData.pgn);
  const history = source.history({ verbose: true });
  const initialPly = Number(puzzleData.initialPly);
  if (!Number.isInteger(initialPly) || initialPly < 1 || initialPly > history.length)
    throw new Error(`Puzzle has an invalid initialPly (${puzzleData.initialPly}); PGN contains ${history.length} plies.`);
  const setupMove = history[initialPly - 1];
  if (puzzleData.lastMove && uciOf(setupMove) !== puzzleData.lastMove)
    throw new Error(`PGN/setup move mismatch (${uciOf(setupMove)} vs ${puzzleData.lastMove}).`);
  const display = newChess();
  for (let i = 0; i < initialPly; i++) display.move(history[i].san);
  return { chess: display, source: `Source PGN · ply ${initialPly}` };
}
function positionFromFenAndLastMove(puzzleData) {
  if (typeof puzzleData.fen !== 'string' || !puzzleData.fen.trim())
    throw new Error('No usable puzzle FEN was supplied.');
  const display = newChess(puzzleData.fen);
  const result = display.move(parseUci(puzzleData.lastMove));
  if (!result) throw new Error('Lichess setup move is not legal from the supplied FEN.');
  return { chess: display, source: 'Puzzle FEN + setup move' };
}
function buildDisplayPosition(data) {
  const puzzle = data?.puzzle;
  if (!puzzle || typeof puzzle.id !== 'string') throw new Error('Lichess response is missing the puzzle ID.');
  if (!Array.isArray(puzzle.solution) || !puzzle.solution.length) throw new Error('Lichess response is missing the puzzle solution.');
  try { return { ...positionFromPgn(data.game, puzzle), puzzle }; }
  catch (pgnError) {
    try { return { ...positionFromFenAndLastMove(puzzle), puzzle }; }
    catch (fenError) {
      throw new Error(`Could not reconstruct the board. PGN: ${pgnError.message} FEN fallback: ${fenError.message}`);
    }
  }
}
function clearSelection() { selectedSquare = null; legalMoves = []; }
function squareFromView(rowIndex, fileIndex, orientation) {
  const files = orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
  const rank = orientation === 'w' ? 8 - rowIndex : rowIndex + 1;
  return files[fileIndex] + rank;
}
function renderBoard() {
  const boardEl = $('board');
  boardEl.replaceChildren();
  const orientation = game.turn();
  const board = game.board();
  for (let rowIndex = 0; rowIndex < 8; rowIndex++) {
    for (let fileIndex = 0; fileIndex < 8; fileIndex++) {
      const square = squareFromView(rowIndex, fileIndex, orientation);
      const rank = Number(square[1]);
      const file = square.charCodeAt(0) - 97;
      const piece = board[8 - rank][file];
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `square ${(file + rank) % 2 === 0 ? 'light' : 'dark'}`;
      cell.dataset.square = square;
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', `${square}${piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ' empty'}`);
      if (selectedSquare === square) cell.classList.add('selected');
      const legal = legalMoves.find(m => m.to === square);
      if (legal) cell.classList.add(piece ? 'legal-capture' : 'legal-target');
      if (piece) {
        const glyph = document.createElement('span');
        glyph.className = `piece ${piece.color === 'w' ? 'white' : 'black'}`;
        glyph.textContent = PIECES[piece.color][piece.type];
        cell.append(glyph);
      }
      if (fileIndex === 0) {
        const label = document.createElement('span');
        label.className = 'coord rank'; label.textContent = String(rank); cell.append(label);
      }
      if (rowIndex === 7) {
        const label = document.createElement('span');
        label.className = 'coord file'; label.textContent = square[0]; cell.append(label);
      }
      cell.addEventListener('click', () => onSquareClick(square));
      boardEl.append(cell);
    }
  }
}
function updateTurnLabels() {
  $('turn-label').textContent = game.turn() === 'w' ? 'White to move' : 'Black to move';
  $('orientation-label').textContent = game.turn() === 'w' ? 'White at bottom' : 'Black at bottom';
}
function onSquareClick(square) {
  if (!active || loading || !game || !currentPuzzle) return;
  const piece = game.get(square);
  if (!selectedSquare) {
    if (!piece || piece.color !== game.turn()) {
      setStatus(`Select a ${game.turn() === 'w' ? 'white' : 'black'} piece first.`, 'info');
      return;
    }
    selectedSquare = square;
    legalMoves = game.moves({ square, verbose: true });
    renderBoard();
    setStatus(legalMoves.length ? 'Choose a highlighted destination square.' : 'That piece has no legal moves. Select another piece.', 'info');
    return;
  }
  if (square === selectedSquare) {
    clearSelection(); renderBoard(); setStatus('Selection cleared. Choose a piece to move.'); return;
  }
  if (piece && piece.color === game.turn()) {
    selectedSquare = square;
    legalMoves = game.moves({ square, verbose: true });
    renderBoard();
    setStatus('Piece selected. Choose a highlighted destination.', 'info');
    return;
  }
  const candidate = legalMoves.find(move => move.to === square);
  if (!candidate) {
    setStatus('That is not a legal destination. Choose a highlighted square.', 'error');
    return;
  }
  const move = { from: candidate.from, to: candidate.to };
  if (candidate.promotion) move.promotion = 'q';
  let played;
  try { played = game.move(move); }
  catch (error) { setStatus(`Move could not be made: ${error.message}`, 'error'); return; }
  clearSelection();
  if (game.isCheckmate()) {
    renderBoard(); updateTurnLabels(); onPuzzleSolved(played);
  } else {
    game.undo();
    renderBoard();
    setStatus('Legal move, but it is not checkmate. Try another move.', 'error');
  }
}
async function fetchPuzzle() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(API_URL, {
      method: 'GET',
      mode: 'cors',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal
    });
    if (response.status === 429) throw new Error('Lichess rate limit reached. Please wait 60 seconds before retrying.');
    if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}.`);
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Lichess request timed out after 20 seconds.');
    if (error instanceof TypeError) throw new Error('Could not contact Lichess. Check your internet connection, VPN, or browser content blocker.');
    throw error;
  } finally { clearTimeout(timeout); }
}
async function loadNextPuzzle() {
  if (loading || solvedIds.length >= TARGET) return;
  // A scheduled advance is consumed exactly once. Clear any stale timer.
  if (advanceTimer !== null) {
    clearTimeout(advanceTimer);
    advanceTimer = null;
  }
  advanceScheduled = false;
  loading = true;
  clearSelection();
  setStartButton('Loading puzzle…', true);
  $('reset-button').disabled = true;
  currentPuzzle = null;
  game = null;
  setStatus('Connecting to Lichess and preparing the board…');
  showPlaceholder('Loading your puzzle', 'Fetching a Mate in 1 position. No solution move will be played automatically.');
  try {
    await ensureChessEngine();
    let result = null;
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const data = await fetchPuzzle();
      const id = data?.puzzle?.id;
      if (typeof id !== 'string') throw new Error('Lichess returned data without a puzzle ID.');
      if (solvedIds.includes(id) || seenThisRun.has(id)) {
        lastError = new Error('Lichess returned a puzzle already used in this challenge.');
        continue;
      }
      try {
        result = buildDisplayPosition(data);
        break;
      } catch (error) {
        lastError = error;
        seenThisRun.add(id);
      }
    }
    if (!result) throw lastError || new Error('Could not find a fresh valid puzzle. Please retry.');
    currentPuzzle = result.puzzle;
    game = result.chess;
    seenThisRun.add(currentPuzzle.id);
    clearSelection();
    renderBoard();
    updateTurnLabels();
    $('puzzle-title').textContent = 'Find checkmate in one';
    $('rating').textContent = Number.isFinite(currentPuzzle.rating) ? `${currentPuzzle.rating} RATING` : 'RATING —';
    $('puzzle-id').textContent = currentPuzzle.id;
    $('puzzle-number').textContent = Math.min(TARGET, solvedIds.length + 1);
    $('board-frame').hidden = false;
    $('turn-row').hidden = false;
    $('puzzle-meta').hidden = false;
    $('placeholder').hidden = true;
    setStartButton('Puzzle loaded — solve on the board', true);
    setStatus('Puzzle loaded. Select a piece and find checkmate in one move.', 'success');
  } catch (error) {
    currentPuzzle = null;
    game = null;
    showPlaceholder('Could not load a puzzle', 'No move has been played. Tap Retry after checking your connection.');
    setStartButton('Retry loading puzzle', false);
    setStatus(`Puzzle loading failed: ${error.message}`, 'error');
  } finally {
    loading = false;
    $('reset-button').disabled = false;
  }
}
function onPuzzleSolved(move) {
  // Ignore duplicate solve events and ensure only one next-puzzle timer exists.
  if (!currentPuzzle || solvedIds.includes(currentPuzzle.id) || advanceScheduled) return;
  solvedIds.push(currentPuzzle.id);
  saveSolvedIds();
  updateProgress();
  setStatus(`Excellent! ${move.san} is checkmate. Puzzle solved!`, 'success');
  $('puzzle-number').textContent = Math.min(TARGET, solvedIds.length);
  currentPuzzle = null;
  if (solvedIds.length >= TARGET) {
    active = false;
    $('puzzle-title').textContent = '100 puzzles completed!';
    setStartButton('Challenge completed!', true);
    setStatus('Congratulations! You solved 100 different Mate in 1 puzzles.', 'success');
    return;
  }
  setStartButton('Next puzzle in 5 seconds…', true);
  advanceScheduled = true;
  if (advanceTimer !== null) clearTimeout(advanceTimer);
  advanceTimer = setTimeout(() => {
    advanceTimer = null;
    if (!active || loading || currentPuzzle) {
      advanceScheduled = false;
      return;
    }
    advanceScheduled = false;
    loadNextPuzzle();
  }, 5000);
}
async function startChallenge() {
  if (loading || solvedIds.length >= TARGET) return;
  active = true;
  if (advanceTimer !== null) clearTimeout(advanceTimer);
  advanceTimer = null;
  advanceScheduled = false;
  await loadNextPuzzle();
}
function resetProgress() {
  if (!confirm('Reset all saved progress and start again from 0/100?')) return;
  if (advanceTimer !== null) clearTimeout(advanceTimer);
  advanceTimer = null;
  advanceScheduled = false;
  solvedIds = [];
  seenThisRun.clear();
  active = false;
  loading = false;
  currentPuzzle = null;
  game = null;
  clearSelection();
  saveSolvedIds(); updateProgress();
  showPlaceholder('Ready to begin?', 'Start the challenge to load your first public Lichess Mate in 1 puzzle.');
  $('puzzle-title').textContent = 'Ready for your first puzzle';
  $('rating').textContent = 'RATING —';
  setStartButton('Start 100-puzzle challenge', false);
  setStatus('Progress reset. Your challenge is ready.', 'info');
}

// Register interactions immediately. A CDN failure can no longer leave Start inert.
$('start-button').addEventListener('click', startChallenge);
$('reset-button').addEventListener('click', resetProgress);
updateProgress();
if (solvedIds.length >= TARGET) {
  $('puzzle-title').textContent = '100 puzzles completed!';
  showPlaceholder('Challenge completed', 'You have solved 100 different Mate in 1 puzzles. Congratulations!');
  setStartButton('Challenge completed!', true);
  setStatus('Congratulations! You completed the challenge.', 'success');
}
