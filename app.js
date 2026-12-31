import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';

const $ = (id) => document.getElementById(id);
const TARGET = 100;
const STORAGE_KEY = 'chessmind-v040-mate1-solved';
const API_URL = 'https://lichess.org/api/puzzle/next?angle=mateIn1';
const PIECES = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' }
};

let game = null;
let currentPuzzle = null;
let selectedSquare = null;
let loading = false;
let challengeStarted = false;
let solvedIds = loadSolvedIds();
let sessionSeen = new Set();
let autoAdvanceTimer = null;
let pendingPromotionMoves = [];
let puzzleSolved = false;

function loadSolvedIds() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveSolvedIds() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(solvedIds));
  } catch {
    setStatus('Puzzle solved, but this browser could not save progress. Keep this tab open.', 'bad');
  }
}

function updateProgress() {
  const count = Math.min(solvedIds.length, TARGET);
  const percent = Math.round((count / TARGET) * 100);
  $('progress-text').innerHTML = `${count} <span>/ ${TARGET} solved</span>`;
  $('progress-percent').textContent = `${percent}%`;
  $('progress-fill').style.width = `${percent}%`;
  $('progress-bar').setAttribute('aria-valuenow', String(count));
  $('challenge-note').textContent = count >= TARGET
    ? 'Challenge complete! You solved 100 different Mate in 1 puzzles.'
    : 'Your solved puzzle IDs are saved in this browser. No Python, account or installation required. Internet connection required.';
  $('start-button').textContent = count >= TARGET ? 'Challenge completed' : challengeStarted ? 'Challenge in progress' : 'Start 100-puzzle challenge';
  $('start-button').disabled = count >= TARGET || loading || (challengeStarted && currentPuzzle !== null && !puzzleSolved);
}

function setStatus(message, kind = 'normal') {
  const status = $('status');
  status.classList.toggle('good', kind === 'good');
  status.classList.toggle('bad', kind === 'bad');
  $('status-text').textContent = message;
}

function setLoading(value) {
  loading = value;
  $('start-button').disabled = value || solvedIds.length >= TARGET;
  $('next-button').disabled = value;
  if (value) $('start-button').textContent = 'Loading puzzle…';
  else updateProgress();
}

function uciToMove(uci) {
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    throw new Error(`Invalid UCI move received: ${String(uci)}`);
  }
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    ...(uci[4] ? { promotion: uci[4] } : {})
  };
}

function playUci(position, uci) {
  const move = uciToMove(uci);
  const played = position.move(move);
  if (!played) throw new Error(`Move ${uci} is not legal in the reconstructed position.`);
  return played;
}

/*
 * IMPORTANT: For the public Lichess puzzle API, puzzle.fen is already the
 * position presented to the solver, AFTER the opponent's setup move.
 * puzzle.lastMove is descriptive metadata and MUST NOT be played again.
 * (The downloadable puzzle database uses a different FEN convention.)
 *
 * puzzle.solution[0] is the player's answer. Validate it on a COPY only;
 * never advance the displayed board during puzzle loading.
 */
function preparePuzzle(apiData) {
  const puzzle = apiData?.puzzle;
  if (!puzzle || typeof puzzle.id !== 'string') throw new Error('Lichess response is missing the puzzle ID.');
  if (typeof puzzle.fen !== 'string' || !puzzle.fen.trim()) throw new Error('Lichess response is missing puzzle.fen.');
  if (!Array.isArray(puzzle.solution) || puzzle.solution.length !== 1) {
    throw new Error('This is not a one-move Mate in 1 puzzle.');
  }
  if (!Array.isArray(puzzle.themes) || !puzzle.themes.includes('mateIn1')) {
    throw new Error('Lichess returned a puzzle without the mateIn1 theme.');
  }

  // The API FEN already includes puzzle.lastMove. Display it as-is.
  const displayedGame = new Chess(puzzle.fen);
  if (displayedGame.isGameOver()) throw new Error('The supplied puzzle position is already over; puzzle rejected.');

  // Verify the one-move answer on a separate temporary game.
  const verificationGame = new Chess(displayedGame.fen());
  playUci(verificationGame, puzzle.solution[0]);
  if (!verificationGame.isCheckmate()) {
    throw new Error('The supplied solution does not produce checkmate in one; puzzle rejected.');
  }

  return {
    id: puzzle.id,
    rating: Number.isFinite(puzzle.rating) ? puzzle.rating : null,
    themes: puzzle.themes,
    solution: puzzle.solution[0],
    lastMove: typeof puzzle.lastMove === 'string' ? puzzle.lastMove : null,
    game: displayedGame,
    turn: displayedGame.turn()
  };
}

async function fetchOnePuzzle() {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(API_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal
    });
    if (response.status === 429) throw new Error('Lichess rate-limited this request. Please wait about 60 seconds before retrying.');
    if (!response.ok) throw new Error(`Lichess API returned HTTP ${response.status}.`);
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Lichess took too long to respond. Please retry.');
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function loadNextPuzzle() {
  if (loading || solvedIds.length >= TARGET) return;
  clearTimeout(autoAdvanceTimer);
  setLoading(true);
  currentPuzzle = null;
  game = null;
  selectedSquare = null;
  pendingPromotionMoves = [];
  puzzleSolved = false;
  $('promotion-choices').hidden = true;
  $('promotion-choices').replaceChildren();
  $('board-wrap').hidden = true;
  $('turn-row').hidden = true;
  $('puzzle-meta').hidden = true;
  $('empty-state').hidden = false;
  setStatus('Fetching and verifying a new Lichess Mate in 1 puzzle…');

  try {
    // One request per user action: avoid rapid polling and respect Lichess rate limits.
    const data = await fetchOnePuzzle();
    const accepted = preparePuzzle(data);
    if (solvedIds.includes(accepted.id) || sessionSeen.has(accepted.id)) {
      throw new Error('Lichess returned a puzzle already solved or seen in this session. Tap Retry for another.');
    }

    // Critical: assign the position AFTER lastMove. Do not play solution here.
    currentPuzzle = accepted;
    game = accepted.game;
    selectedSquare = null;
    pendingPromotionMoves = [];
    puzzleSolved = false;
    sessionSeen.add(accepted.id);
    renderBoard();
    $('empty-state').hidden = true;
    $('board-wrap').hidden = false;
    $('turn-row').hidden = false;
    $('puzzle-meta').hidden = false;
    $('rating-pill').textContent = accepted.rating === null ? 'RATING —' : `${accepted.rating} RATING`;
    $('puzzle-id').textContent = `Puzzle ${accepted.id}`;
    $('turn-label').textContent = accepted.turn === 'w' ? 'White to move' : 'Black to move';
    $('move-label').textContent = 'Find checkmate in one';
    $('next-button').hidden = true;
    $('promotion-choices').hidden = true;
    setStatus(`Puzzle loaded. ${accepted.turn === 'w' ? 'White' : 'Black'} to move. Find checkmate in one.`, 'good');
  } catch (error) {
    setStatus(`Puzzle loading failed: ${error.message}`, 'bad');
    $('empty-state').hidden = false;
    $('empty-state').querySelector('h2').textContent = 'Could not load a puzzle';
    $('empty-state').querySelector('p').textContent = 'No move has been played. Tap Retry to request another puzzle.';
    $('next-button').hidden = false;
    $('next-button').textContent = 'Retry';
  } finally {
    setLoading(false);
  }
}

function renderBoard() {
  if (!game) return;
  const board = $('board');
  board.replaceChildren();
  const rows = game.board();
  const legalMoves = selectedSquare ? game.moves({ square: selectedSquare, verbose: true }) : [];
  const destinations = new Map(legalMoves.map((move) => [move.to, move]));

  rows.forEach((row, rankIndex) => {
    row.forEach((piece, fileIndex) => {
      const squareName = 'abcdefgh'[fileIndex] + String(8 - rankIndex);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `square ${(rankIndex + fileIndex) % 2 === 0 ? 'light' : 'dark'}`;
      button.dataset.square = squareName;
      button.setAttribute('aria-label', `${squareName}${piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}`);
      if (selectedSquare === squareName) button.classList.add('selected');
      const targetMove = destinations.get(squareName);
      if (targetMove) button.classList.add(targetMove.captured ? 'legal-capture' : 'legal-target');

      if (piece) {
        const span = document.createElement('span');
        span.className = `piece ${piece.color === 'w' ? 'white' : 'black'}`;
        span.textContent = PIECES[piece.color][piece.type];
        button.append(span);
      }
      if (fileIndex === 0) {
        const rank = document.createElement('span');
        rank.className = 'coord rank';
        rank.textContent = String(8 - rankIndex);
        button.append(rank);
      }
      if (rankIndex === 7) {
        const file = document.createElement('span');
        file.className = 'coord file';
        file.textContent = 'abcdefgh'[fileIndex];
        button.append(file);
      }
      button.addEventListener('click', () => onSquareClick(squareName));
      board.append(button);
    });
  });
}

function onSquareClick(square) {
  if (!game || !currentPuzzle || loading || game.isGameOver()) return;
  const piece = game.get(square);

  if (selectedSquare) {
    const possible = game.moves({ square: selectedSquare, verbose: true });
    const chosen = possible.find((move) => move.to === square);
    if (chosen) {
      const sameDestination = possible.filter((move) => move.to === square);
      if (sameDestination.length > 1) {
        showPromotionChoices(sameDestination);
      } else {
        submitMove(chosen);
      }
      return;
    }
  }

  if (piece && piece.color === game.turn()) {
    selectedSquare = square;
    renderBoard();
    return;
  }
  selectedSquare = null;
  renderBoard();
}

function showPromotionChoices(moves) {
  pendingPromotionMoves = moves;
  const wrap = $('promotion-choices');
  wrap.replaceChildren();
  const names = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
  moves.forEach((move) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = names[move.promotion] || move.promotion;
    button.addEventListener('click', () => {
      wrap.hidden = true;
      pendingPromotionMoves = [];
      submitMove(move);
    });
    wrap.append(button);
  });
  wrap.hidden = false;
}

function submitMove(move) {
  const expected = currentPuzzle.solution;
  const playedUci = move.from + move.to + (move.promotion || '');
  if (playedUci !== expected) {
    selectedSquare = null;
    setStatus('Not quite. That move is legal, but it does not solve this puzzle. Try again.', 'bad');
    renderBoard();
    return;
  }

  const played = game.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
  selectedSquare = null;
  pendingPromotionMoves = [];
  $('promotion-choices').hidden = true;
  if (!played || !game.isCheckmate()) {
    if (played) game.undo();
    setStatus('Move did not produce checkmate. Puzzle remains unchanged; try again.', 'bad');
    renderBoard();
    return;
  }

  puzzleSolved = true;
  if (!solvedIds.includes(currentPuzzle.id)) {
    solvedIds.push(currentPuzzle.id);
    saveSolvedIds();
  }
  updateProgress();
  renderBoard();
  $('turn-label').textContent = 'Checkmate!';
  $('move-label').textContent = 'Puzzle solved';

  if (solvedIds.length >= TARGET) {
    challengeStarted = false;
    $('start-button').textContent = 'Challenge completed';
    $('start-button').disabled = true;
    setStatus('Outstanding! You completed all 100 unique Mate in 1 puzzles.', 'good');
    return;
  }

  setStatus(`Correct — checkmate! ${solvedIds.length}/${TARGET}. Loading the next puzzle…`, 'good');
  autoAdvanceTimer = window.setTimeout(() => {
    if (challengeStarted && !loading && solvedIds.length < TARGET) loadNextPuzzle();
  }, 1200);
}

function startChallenge() {
  if (loading || solvedIds.length >= TARGET || (challengeStarted && currentPuzzle !== null && !puzzleSolved)) return;
  challengeStarted = true;
  loadNextPuzzle();
}

$('start-button').addEventListener('click', startChallenge);
$('next-button').addEventListener('click', () => {
  challengeStarted = true;
  loadNextPuzzle();
});
updateProgress();
