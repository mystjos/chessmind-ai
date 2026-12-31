import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const pieces = { K:'♔', Q:'♕', R:'♖', B:'♗', N:'♘', P:'♙', k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' };
const sample = {
  title: 'Checkmate in one', rating: 600, themes: ['mateIn1', 'checkmate'],
  fen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 1',
  solution: ['g6g7'], source: 'https://lichess.org/training'
};

let game = new Chess();
let puzzle = sample;
let solutionIndex = 0;
let selected = null;
let solved = false;
let revealed = false;
let attempts = 0;
let correct = 0;
let hints = 0;
let moveHistory = [];
let loadingPuzzle = false;
let mateMode = false;
let autoAdvanceTimer = null;
const seenPuzzleIds = new Set();
const MATE_TARGET = 100;
const MATE_STORAGE_KEY = 'chessmind-mate-in-1-solved-v1';
let mateSolvedIds = loadMateSolvedIds();

function loadMateSolvedIds() {
  try {
    const value = JSON.parse(localStorage.getItem(MATE_STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}
function saveMateSolvedIds() {
  try { localStorage.setItem(MATE_STORAGE_KEY, JSON.stringify(mateSolvedIds)); } catch {}
}
function updateMateProgress() {
  const count = Math.min(mateSolvedIds.length, MATE_TARGET);
  $('mateProgressText').textContent = `${count} / ${MATE_TARGET} solved`;
  $('mateProgressFill').style.width = `${count / MATE_TARGET * 100}%`;
  $('mateChallengeNote').textContent = count >= MATE_TARGET
    ? 'Challenge complete! You solved 100 unique Mate in 1 puzzles.'
    : 'Solve 100 different one-move checkmates. Your progress is saved on this device.';
  $('mateChallengeNote').classList.toggle('challenge-complete', count >= MATE_TARGET);
}
function squareName(file, rank) { return 'abcdefgh'[file] + (8 - rank); }
function render() {
  boardEl.innerHTML = '';
  const legal = selected ? game.moves({ square: selected, verbose: true }) : [];
  const targets = new Map(legal.map(move => [move.to, move]));
  game.board().forEach((row, rank) => row.forEach((piece, file) => {
    const square = squareName(file, rank);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `square ${(rank + file) % 2 === 0 ? 'light' : 'dark'}`;
    button.setAttribute('role', 'gridcell');
    button.setAttribute('aria-label', `${square}${piece ? ' ' + (piece.color === 'w' ? 'white ' : 'black ') + piece.type : ''}`);
    if (selected === square) button.classList.add('selected');
    if (targets.has(square)) button.classList.add(targets.get(square).captured ? 'capture' : 'target');
    if (piece) {
      const span = document.createElement('span');
      span.className = `piece ${piece.color === 'w' ? 'white' : 'black'}`;
      span.textContent = pieces[piece.color === 'w' ? piece.type.toUpperCase() : piece.type];
      button.append(span);
    }
    if (file === 0) {
      const coord = document.createElement('span'); coord.className = 'coord rank'; coord.textContent = 8 - rank; button.append(coord);
    }
    if (rank === 7) {
      const coord = document.createElement('span'); coord.className = 'coord file'; coord.textContent = 'abcdefgh'[file]; button.append(coord);
    }
    button.addEventListener('click', () => onSquare(square));
    boardEl.append(button);
  }));
  $('turnLabel').textContent = game.turn() === 'w' ? 'White to move' : 'Black to move';
  $('moveCounter').textContent = `Move ${game.moveNumber()}`;
}
function uci(move) { return move.from + move.to + (move.promotion || ''); }
function setStatus(message, kind = 'normal') {
  $('statusText').textContent = message;
  const dot = document.querySelector('.status-dot');
  if (dot) dot.style.background = kind === 'good' ? '#a3e635' : kind === 'bad' ? '#fb7185' : '#a3e635';
}
function updateScore() {
  $('scoreText').textContent = `${correct} solved · ${attempts} tried`;
  $('progressFill').style.width = attempts ? `${Math.round(correct / attempts * 100)}%` : '0%';
}
function onSquare(square) {
  if (solved || revealed || loadingPuzzle) return;
  const piece = game.get(square);
  if (selected) {
    const legalMoves = game.moves({ square: selected, verbose: true });
    const target = legalMoves.find(move => move.to === square);
    if (target) { makePlayerMove(target); return; }
  }
  if (piece && piece.color === game.turn()) { selected = square; render(); return; }
  selected = null; render();
}
function makePlayerMove(move) {
  const played = game.move({ from: move.from, to: move.to, promotion: move.promotion || 'q' });
  selected = null;
  if (!played) return;
  moveHistory.push(played);
  const expected = puzzle.solution[solutionIndex];
  if (uci(played) !== expected) {
    attempts++;
    game.undo(); moveHistory.pop();
    setStatus('Not quite. Try another move.', 'bad'); updateScore(); render(); return;
  }
  solutionIndex++;
  if (solutionIndex >= puzzle.solution.length) {
    if (mateMode && !game.isCheckmate()) {
      game.undo(); solutionIndex--; moveHistory.pop();
      setStatus('That move does not deliver checkmate. Try again.', 'bad'); render(); return;
    }
    solved = true; attempts++; correct++;
    if (mateMode && puzzle.id && !mateSolvedIds.includes(puzzle.id)) {
      mateSolvedIds.push(puzzle.id); saveMateSolvedIds(); updateMateProgress();
    }
    updateScore(); render();
    if (mateMode) {
      const count = Math.min(mateSolvedIds.length, MATE_TARGET);
      if (count >= MATE_TARGET) {
        setStatus('🏆 Congratulations! You completed all 100 Mate in 1 puzzles!', 'good');
      } else {
        setStatus(`Checkmate! Puzzle solved · ${count}/${MATE_TARGET}. Next puzzle loading…`, 'good');
        clearTimeout(autoAdvanceTimer);
        autoAdvanceTimer = setTimeout(() => {
          if (mateMode && solved && mateSolvedIds.length < MATE_TARGET) loadMateInOne();
        }, 1200);
      }
    } else {
      setStatus('Excellent! Puzzle solved.', 'good');
    }
    return;
  }
  const reply = puzzle.solution[solutionIndex];
  const response = game.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] || 'q' });
  if (!response) {
    setStatus('Puzzle line could not be replayed. Please load another puzzle.', 'bad'); render(); return;
  }
  solutionIndex++;
  if (solutionIndex >= puzzle.solution.length) {
    solved = true; attempts++; correct++; setStatus('Excellent! Puzzle solved.', 'good'); updateScore(); render(); return;
  }
  setStatus('Good move. Find the next move.', 'good'); render();
}
function formatTheme(theme) {
  const labels = {
    fork: 'Fork', pin: 'Pin', mate: 'Checkmate', sacrifice: 'Sacrifice',
    discoveredAttack: 'Discovered attack', deflection: 'Deflection', endgame: 'Endgame',
    hangingPiece: 'Hanging piece', mateIn1: 'Mate in 1', mateIn2: 'Mate in 2',
    crushing: 'Crushing', advantage: 'Advantage'
  };
  return labels[theme] || theme.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase());
}
function cancelAutoAdvance() { if (autoAdvanceTimer) clearTimeout(autoAdvanceTimer); autoAdvanceTimer = null; }
function resetPuzzle(data) {
  cancelAutoAdvance();
  mateMode = false; puzzle = data; game = new Chess(data.fen); solutionIndex = 0;
  selected = null; solved = false; revealed = false; moveHistory = [];
  $('puzzleTitle').textContent = data.title || 'Lichess puzzle';
  $('ratingPill').textContent = data.rating ? `${data.rating} RATING` : 'PUZZLE';
  $('themeText').textContent = (data.themes || ['Tactics']).slice(0, 2).map(formatTheme).join(', ');
  $('difficultyText').textContent = data.rating ? (data.rating < 1200 ? 'Beginner' : data.rating < 1800 ? 'Intermediate' : 'Advanced') : 'Unrated';
  $('sourceLink').href = data.source || 'https://lichess.org/training';
  $('hintBtn').disabled = false; $('solutionBtn').disabled = false;
  setStatus('Find the best move.'); render();
}
function applyUci(chess, uciMove) {
  if (typeof uciMove !== 'string' || uciMove.length < 4) return null;
  return chess.move({ from: uciMove.slice(0, 2), to: uciMove.slice(2, 4), promotion: uciMove[4] || 'q' });
}
function normaliseLichessPuzzle(data) {
  const p = data?.puzzle || data;
  if (!p?.fen || !Array.isArray(p.solution) || !p.solution.length || !p.lastMove) {
    throw new Error('Lichess puzzle response is missing FEN, lastMove, or solution data.');
  }
  const id = p.id || p.puzzleId;
  if (!id) throw new Error('Lichess did not provide a puzzle ID.');
  // Lichess puzzle FEN is BEFORE the opponent's preceding move.
  // Apply puzzle.lastMove to obtain the exact position shown to the solver.
  const position = new Chess(p.fen);
  const setupMove = applyUci(position, p.lastMove);
  if (!setupMove) throw new Error(`Could not apply Lichess setup move ${p.lastMove} to its FEN.`);
  return {
    title: `Lichess puzzle · ${id}`, id, rating: p.rating,
    themes: Array.isArray(p.themes) ? p.themes : [],
    fen: position.fen(), solution: p.solution, lastMove: p.lastMove,
    source: `https://lichess.org/training/${id}`
  };
}
async function fetchLichessPuzzle(url, label) {
  if (loadingPuzzle) return;
  loadingPuzzle = true; $('dailyBtn').disabled = true; $('nextBtn').disabled = true;
  setStatus(`Connecting to Lichess · ${label}…`);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}`);
    const next = normaliseLichessPuzzle(await response.json());
    if (next.id && seenPuzzleIds.has(next.id)) { setStatus('Lichess returned a puzzle already seen in this session. Tap Next puzzle again.'); return; }
    if (next.id) seenPuzzleIds.add(next.id);
    resetPuzzle(next); setStatus(`${label} loaded. Find the best move.`, 'good');
  } catch (error) {
    setStatus(`Could not load puzzle: ${error.message}. Check your connection or try again.`, 'bad');
  } finally { loadingPuzzle = false; $('dailyBtn').disabled = false; $('nextBtn').disabled = false; }
}
async function loadDaily() { await fetchLichessPuzzle('https://lichess.org/api/puzzle/daily', 'Lichess daily puzzle'); }
async function loadNextPuzzle() {
  const theme = $('themeSelect').value;
  const url = new URL('https://lichess.org/api/puzzle/next');
  if (theme !== 'any') url.searchParams.set('angle', theme);
  await fetchLichessPuzzle(url.toString(), theme === 'any' ? 'Random Lichess puzzle' : `${formatTheme(theme)} puzzle`);
}
function prepareMateInOne(data) {
  if (!Array.isArray(data.solution) || data.solution.length !== 1) return null;
  const test = new Chess(data.fen);
  const matingMove = applyUci(test, data.solution[0]);
  if (!matingMove || !test.isCheckmate()) return null;
  return new Chess(data.fen);
}
async function loadMateInOne() {
  if (loadingPuzzle) return;
  cancelAutoAdvance();
  if (mateSolvedIds.length >= MATE_TARGET) { setStatus('You have completed all 100 Mate in 1 puzzles!', 'good'); return; }
  loadingPuzzle = true; $('mateChallengeBtn').disabled = true; $('nextBtn').disabled = true;
  setStatus('Finding a new, verified Mate in 1 puzzle on Lichess…');
  try {
    let accepted = null; let prepared = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      const response = await fetch('https://lichess.org/api/puzzle/next?angle=mateIn1', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}`);
      const candidate = normaliseLichessPuzzle(await response.json());
      if (mateSolvedIds.includes(candidate.id) || seenPuzzleIds.has(candidate.id)) continue;
      if (!candidate.themes.includes('mateIn1')) continue;
      const board = prepareMateInOne(candidate);
      if (!board) continue;
      accepted = candidate; prepared = board; break;
    }
    if (!accepted) throw new Error('No new valid Mate in 1 puzzle found after 20 attempts. Please retry.');
    seenPuzzleIds.add(accepted.id); puzzle = accepted; game = prepared; solutionIndex = 0;
    selected = null; solved = false; revealed = false; moveHistory = []; mateMode = true;
    $('puzzleTitle').textContent = `Mate in 1 · ${accepted.id}`;
    $('ratingPill').textContent = `${accepted.rating} RATING`;
    $('themeText').textContent = 'Mate in 1';
    $('difficultyText').textContent = accepted.rating < 1200 ? 'Beginner' : accepted.rating < 1800 ? 'Intermediate' : 'Advanced';
    $('sourceLink').href = accepted.source; $('hintBtn').disabled = false; $('solutionBtn').disabled = false;
    setStatus('Find the one move that delivers checkmate.', 'good'); render();
  } catch (error) {
    setStatus(`Mate in 1 loading failed: ${error.message}`, 'bad');
  } finally {
    loadingPuzzle = false; $('mateChallengeBtn').disabled = false; $('nextBtn').disabled = false; updateMateProgress();
  }
}
function showHint() {
  if (solved || revealed) return;
  hints++;
  const move = puzzle.solution[solutionIndex];
  if (!move) return;
  setStatus(`Hint: look at the piece on ${move.slice(0, 2)}. Its target is ${move.slice(2, 4)}.`);
}
function showSolution() {
  if (solved || revealed) return;
  revealed = true; attempts++;
  const visibleLine = mateMode ? puzzle.solution.slice(solutionIndex) : puzzle.solution;
  setStatus(`Solution: ${visibleLine.join(' → ')}. Load another puzzle to continue.`);
  updateScore(); $('solutionBtn').disabled = true; render();
}

$('dailyBtn').addEventListener('click', loadDaily);
$('mateChallengeBtn').addEventListener('click', loadMateInOne);
$('sampleBtn').addEventListener('click', () => resetPuzzle(sample));
$('hintBtn').addEventListener('click', showHint);
$('solutionBtn').addEventListener('click', showSolution);
$('nextBtn').addEventListener('click', loadNextPuzzle);
resetPuzzle(sample); updateScore(); updateMateProgress();
