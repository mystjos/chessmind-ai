import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';

const $ = (id) => document.getElementById(id);
const API_URL = 'https://lichess.org/api/puzzle/next?angle=mateIn1';
const TARGET = 100;
const STORAGE_KEY = 'chessmind-mate-in-1-v060-solved';
const PIECES = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};

let loading = false;
let active = false;
let currentPuzzle = null;
let game = null;
let selectedSquare = null;
let legalMoves = [];
let solvedIds = loadSolvedIds();
let seenThisRun = new Set();
let advanceTimer = null;

function loadSolvedIds() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? [...new Set(value.filter((x) => typeof x === 'string'))] : [];
  } catch { return []; }
}
function saveSolvedIds() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(solvedIds)); }
  catch { setStatus('Progress could not be saved by this browser. Your current challenge can continue.', 'info'); }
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
  el.classList.remove('error', 'success', 'info');
  if (type !== 'normal') el.classList.add(type);
  $('status-text').textContent = message;
}
function uciOf(move) { return `${move.from}${move.to}${move.promotion || ''}`; }
function parseUci(uci) {
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    throw new Error(`Invalid setup move returned by Lichess: ${String(uci)}`);
  }
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci[4] ? { promotion: uci[4] } : {}) };
}

// Rebuild the position shown to the solver. The puzzle's solution is deliberately
// not consulted here. Replay the source PGN through the setup move (lastMove).
function positionFromPgn(gameData, puzzleData) {
  if (!gameData || typeof gameData.pgn !== 'string' || !gameData.pgn.trim()) {
    throw new Error('Lichess did not provide the source game PGN.');
  }
  const source = new Chess();
  source.loadPgn(gameData.pgn);
  const history = source.history({ verbose: true });
  const setupUci = puzzleData.lastMove;
  const expectedIndex = Number.isInteger(puzzleData.initialPly) ? puzzleData.initialPly - 1 : -1;
  const matches = [];
  history.forEach((move, index) => { if (uciOf(move) === setupUci) matches.push(index); });
  if (!matches.length) throw new Error(`Could not locate setup move ${setupUci} in source PGN.`);
  matches.sort((a, b) => {
    if (expectedIndex < 0) return b - a;
    const distance = (i) => Math.min(Math.abs(i - expectedIndex), Math.abs(i - (expectedIndex + 1)));
    return distance(a) - distance(b);
  });
  const setupIndex = matches[0];
  const display = new Chess();
  for (let i = 0; i <= setupIndex; i++) {
    const replayed = display.move(history[i].san);
    if (!replayed) throw new Error(`Could not replay source game at ply ${i + 1}.`);
  }
  return { chess: display, source: `Source PGN replay · ply ${setupIndex + 1}` };
}
function positionFromFenAndLastMove(puzzleData) {
  if (typeof puzzleData.fen !== 'string' || !puzzleData.fen.trim()) throw new Error('Missing puzzle FEN.');
  const display = new Chess(puzzleData.fen);
  display.move(parseUci(puzzleData.lastMove));
  return { chess: display, source: 'Puzzle FEN + setup move' };
}
function buildDisplayPosition(data) {
  const puzzle = data?.puzzle;
  if (!puzzle || typeof puzzle.id !== 'string') throw new Error('Lichess response is missing the puzzle ID.');
  if (typeof puzzle.lastMove !== 'string') throw new Error('Lichess response is missing lastMove.');
  try { return { ...positionFromPgn(data.game, puzzle), puzzle }; }
  catch (pgnError) {
    try { return { ...positionFromFenAndLastMove(puzzle), puzzle }; }
    catch (fenError) { throw new Error(`Position reconstruction failed. PGN: ${pgnError.message} FEN: ${fenError.message}`); }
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
      const legal = legalMoves.find((m) => m.to === square);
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
    setStatus(legalMoves.length ? 'Choose one of the highlighted destination squares.' : 'That piece has no legal moves. Select another piece.', 'info');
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

  const candidate = legalMoves.find((move) => move.to === square);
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
    setStatus('Not checkmate. Try another move.', 'error');
  }
}

async function fetchPuzzle() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(API_URL, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: controller.signal });
    if (response.status === 429) throw new Error('Lichess rate limit reached. Wait a little and retry.');
    if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}.`);
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Lichess request timed out. Please retry.');
    throw error;
  } finally { clearTimeout(timeout); }
}

async function loadNextPuzzle() {
  if (loading || solvedIds.length >= TARGET) return;
  loading = true;
  clearSelection();
  $('start-button').disabled = true;
  $('start-button').textContent = 'Loading puzzle…';
  $('reset-button').disabled = true;
  currentPuzzle = null;
  game = null;
  setStatus('Fetching a new Lichess Mate in 1 puzzle…');
  $('placeholder').hidden = false;
  $('placeholder-title').textContent = 'Loading your next puzzle';
  $('placeholder-text').textContent = 'Preparing the board. No solution move is being played automatically.';
  $('board-frame').hidden = true;
  $('turn-row').hidden = true;
  $('puzzle-meta').hidden = true;
  try {
    let result = null;
    let lastError = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const data = await fetchPuzzle();
      const id = data?.puzzle?.id;
      if (typeof id !== 'string') throw new Error('Lichess response did not include a puzzle ID.');
      if (solvedIds.includes(id) || seenThisRun.has(id)) continue;
      try { result = buildDisplayPosition(data); break; }
      catch (error) { lastError = error; seenThisRun.add(id); }
    }
    if (!result) throw lastError || new Error('Could not find a new puzzle. Please retry in a moment.');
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
    $('start-button').textContent = 'Solve the puzzle above';
    setStatus('Puzzle loaded. Select a piece and find the one-move checkmate.', 'success');
  } catch (error) {
    $('placeholder').hidden = false;
    $('placeholder-title').textContent = 'Could not load a puzzle';
    $('placeholder-text').textContent = 'No move has been played. Tap Retry to request another puzzle.';
    $('start-button').textContent = 'Retry';
    setStatus(`Puzzle loading failed: ${error.message}`, 'error');
  } finally {
    loading = false;
    $('reset-button').disabled = false;
    $('start-button').disabled = Boolean(currentPuzzle) || solvedIds.length >= TARGET;
  }
}

function onPuzzleSolved(move) {
  if (!currentPuzzle || solvedIds.includes(currentPuzzle.id)) return;
  solvedIds.push(currentPuzzle.id);
  saveSolvedIds();
  updateProgress();
  setStatus(`Excellent! ${move.san} is checkmate. Puzzle solved!`, 'success');
  $('puzzle-number').textContent = Math.min(TARGET, solvedIds.length);
  $('start-button').textContent = solvedIds.length >= TARGET ? 'Challenge completed!' : 'Loading next puzzle…';
  $('start-button').disabled = true;
  currentPuzzle = null;
  if (solvedIds.length >= TARGET) {
    active = false;
    $('puzzle-title').textContent = '100 puzzles completed!';
    $('start-button').textContent = 'Challenge completed!';
    $('start-button').disabled = true;
    setStatus('Congratulations! You solved 100 different Mate in 1 puzzles.', 'success');
    return;
  }
  advanceTimer = setTimeout(() => loadNextPuzzle(), 1200);
}

function startChallenge() {
  if (solvedIds.length >= TARGET) return;
  active = true;
  if (advanceTimer) clearTimeout(advanceTimer);
  loadNextPuzzle();
}
function resetProgress() {
  if (!confirm('Reset all saved progress and start again from 0/100?')) return;
  if (advanceTimer) clearTimeout(advanceTimer);
  solvedIds = [];
  seenThisRun.clear();
  active = false;
  currentPuzzle = null;
  game = null;
  clearSelection();
  saveSolvedIds(); updateProgress();
  $('board-frame').hidden = true; $('turn-row').hidden = true; $('puzzle-meta').hidden = true;
  $('placeholder').hidden = false;
  $('placeholder-title').textContent = 'Ready to begin?';
  $('placeholder-text').textContent = 'Start the challenge to load your first public Lichess Mate in 1 puzzle.';
  $('puzzle-title').textContent = 'Ready for your first puzzle';
  $('rating').textContent = 'RATING —';
  $('start-button').disabled = false;
  $('start-button').textContent = 'Start 100-puzzle challenge';
  setStatus('Progress reset. Your challenge is ready.', 'info');
}

$('start-button').addEventListener('click', startChallenge);
$('reset-button').addEventListener('click', resetProgress);
updateProgress();
if (solvedIds.length >= TARGET) {
  $('puzzle-title').textContent = '100 puzzles completed!';
  $('placeholder-title').textContent = 'Challenge completed';
  $('placeholder-text').textContent = 'You have solved 100 different Mate in 1 puzzles. Congratulations!';
  $('start-button').textContent = 'Challenge completed!';
  $('start-button').disabled = true;
  setStatus('Congratulations! You completed the challenge.', 'success');
}
