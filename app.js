import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const pieces = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'
};

const sample = {
  title: 'Checkmate in one',
  rating: 600,
  themes: ['mateIn1', 'checkmate'],
  fen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 1',
  solution: ['g6g7'],
  source: 'https://lichess.org/training'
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
let mateChallengeActive = false;
let mateAutoTimer = null;

const seenPuzzleIds = new Set();
const MATE_TARGET = 100;
const MATE_STORAGE_KEY = 'chessmind-mate-in-1-solved-v2';
let mateSolvedIds = loadMateSolvedIds();

function loadMateSolvedIds() {
  try {
    const value = JSON.parse(localStorage.getItem(MATE_STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveMateSolvedIds() {
  try {
    localStorage.setItem(MATE_STORAGE_KEY, JSON.stringify(mateSolvedIds));
  } catch {
    setStatus('Progress could not be saved by this browser.', 'bad');
  }
}

function updateMateProgress() {
  const count = Math.min(mateSolvedIds.length, MATE_TARGET);
  const text = $('mateProgressText');
  const fill = $('mateProgressFill');
  const note = $('mateChallengeNote');
  if (text) text.textContent = `${count} / ${MATE_TARGET} solved`;
  if (fill) fill.style.width = `${count / MATE_TARGET * 100}%`;
  if (note) {
    note.textContent = count >= MATE_TARGET
      ? 'Challenge complete! You solved 100 unique Mate in 1 puzzles.'
      : 'Solve 100 different one-move checkmates. Your progress is saved on this device.';
    note.classList.toggle('challenge-complete', count >= MATE_TARGET);
  }
}

function squareName(file, rank) {
  return 'abcdefgh'[file] + (8 - rank);
}

function render() {
  if (!boardEl) return;
  boardEl.innerHTML = '';
  const legal = selected ? game.moves({ square: selected, verbose: true }) : [];
  const targets = new Map(legal.map(move => [move.to, move]));
  const rows = game.board();

  rows.forEach((row, rankIndex) => row.forEach((piece, fileIndex) => {
    const square = squareName(fileIndex, rankIndex);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `square ${(rankIndex + fileIndex) % 2 === 0 ? 'light' : 'dark'}`;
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
    if (fileIndex === 0) {
      const coord = document.createElement('span');
      coord.className = 'coord rank';
      coord.textContent = 8 - rankIndex;
      button.append(coord);
    }
    if (rankIndex === 7) {
      const coord = document.createElement('span');
      coord.className = 'coord file';
      coord.textContent = 'abcdefgh'[fileIndex];
      button.append(coord);
    }
    button.addEventListener('click', () => onSquare(square));
    boardEl.append(button);
  }));

  if ($('turnLabel')) $('turnLabel').textContent = game.turn() === 'w' ? 'White to move' : 'Black to move';
  if ($('moveCounter')) $('moveCounter').textContent = `Move ${game.moveNumber()}`;
}

function uci(move) {
  return move.from + move.to + (move.promotion || '');
}

function setStatus(message, kind = 'normal') {
  if ($('statusText')) $('statusText').textContent = message;
  const dot = document.querySelector('.status-dot');
  if (dot) dot.style.background = kind === 'good' ? '#a3e635' : kind === 'bad' ? '#fb7185' : '#a3e635';
}

function updateScore() {
  if ($('scoreText')) $('scoreText').textContent = `${correct} solved · ${attempts} tried`;
  if ($('progressFill')) $('progressFill').style.width = attempts ? `${Math.round(correct / attempts * 100)}%` : '0%';
}

function clearMateAutoTimer() {
  if (mateAutoTimer !== null) {
    window.clearTimeout(mateAutoTimer);
    mateAutoTimer = null;
  }
}

function onSquare(square) {
  if (solved || revealed || loadingPuzzle) return;
  const piece = game.get(square);
  if (selected) {
    const moves = game.moves({ square: selected, verbose: true });
    const target = moves.find(move => move.to === square);
    if (target) {
      makePlayerMove(target);
      return;
    }
  }
  if (piece && piece.color === game.turn()) {
    selected = square;
    render();
    return;
  }
  selected = null;
  render();
}

function makePlayerMove(move) {
  const played = game.move({ from: move.from, to: move.to, promotion: move.promotion || 'q' });
  selected = null;
  if (!played) return;
  moveHistory.push(played);

  const expected = puzzle.solution[solutionIndex];
  if (uci(played) !== expected) {
    attempts++;
    game.undo();
    moveHistory.pop();
    setStatus('Not quite. Try another move.', 'bad');
    updateScore();
    render();
    return;
  }

  solutionIndex++;
  if (solutionIndex >= puzzle.solution.length) {
    if (mateMode && !game.isCheckmate()) {
      game.undo();
      solutionIndex--;
      setStatus('That move does not deliver checkmate. Try again.', 'bad');
      render();
      return;
    }

    solved = true;
    attempts++;
    correct++;

    if (mateMode) {
      if (puzzle.id && !mateSolvedIds.includes(puzzle.id)) {
        mateSolvedIds.push(puzzle.id);
        saveMateSolvedIds();
      }
      updateMateProgress();
      updateScore();
      render();

      if (mateSolvedIds.length >= MATE_TARGET) {
        mateChallengeActive = false;
        setStatus('Congratulations! You completed all 100 unique Mate in 1 puzzles!', 'good');
      } else {
        setStatus(`Checkmate! ${mateSolvedIds.length}/${MATE_TARGET} solved. Next puzzle loading in 1.2 seconds…`, 'good');
        clearMateAutoTimer();
        mateAutoTimer = window.setTimeout(() => {
          mateAutoTimer = null;
          if (mateChallengeActive) loadMateInOne();
        }, 1200);
      }
      return;
    }

    setStatus('Excellent! Puzzle solved.', 'good');
    updateScore();
    render();
    return;
  }

  // For ordinary multi-move Lichess puzzles, replay the opponent's forced reply.
  const reply = puzzle.solution[solutionIndex];
  if (!reply) {
    setStatus('Puzzle line is incomplete. Please load another puzzle.', 'bad');
    render();
    return;
  }
  const response = game.move({
    from: reply.slice(0, 2),
    to: reply.slice(2, 4),
    promotion: reply[4] || 'q'
  });
  if (!response) {
    setStatus('Puzzle line could not be replayed. Try another puzzle.', 'bad');
    render();
    return;
  }
  solutionIndex++;
  if (solutionIndex >= puzzle.solution.length) {
    solved = true;
    attempts++;
    correct++;
    setStatus('Excellent! Puzzle solved.', 'good');
    updateScore();
    render();
    return;
  }
  setStatus('Good move. Find the next move.', 'good');
  render();
}

function formatTheme(theme) {
  const labels = {
    fork: 'Fork', pin: 'Pin', mate: 'Checkmate', sacrifice: 'Sacrifice',
    discoveredAttack: 'Discovered attack', deflection: 'Deflection',
    endgame: 'Endgame', hangingPiece: 'Hanging piece', mateIn1: 'Mate in 1',
    mateIn2: 'Mate in 2', crushing: 'Crushing', advantage: 'Advantage',
    skewer: 'Skewer', exposedKing: 'Exposed king'
  };
  return labels[theme] || theme.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, char => char.toUpperCase());
}

function resetPuzzle(data) {
  clearMateAutoTimer();
  mateMode = false;
  mateChallengeActive = false;
  puzzle = data;
  game = new Chess(data.fen);
  solutionIndex = 0;
  selected = null;
  solved = false;
  revealed = false;
  moveHistory = [];

  if ($('puzzleTitle')) $('puzzleTitle').textContent = data.title || 'Lichess puzzle';
  if ($('ratingPill')) $('ratingPill').textContent = data.rating ? `${data.rating} RATING` : 'PUZZLE';
  if ($('themeText')) $('themeText').textContent = (data.themes || ['Tactics']).slice(0, 2).map(formatTheme).join(', ');
  if ($('difficultyText')) $('difficultyText').textContent = data.rating ? (data.rating < 1200 ? 'Beginner' : data.rating < 1800 ? 'Intermediate' : 'Advanced') : 'Unrated';
  if ($('sourceLink')) $('sourceLink').href = data.source || 'https://lichess.org/training';
  if ($('hintBtn')) $('hintBtn').disabled = false;
  if ($('solutionBtn')) $('solutionBtn').disabled = false;
  setStatus('Find the best move.');
  render();
}

function getPuzzleFen(data) {
  const p = data?.puzzle || data;
  const gameData = data?.game || {};

  // The official Lichess puzzle response provides the complete game PGN and
  // puzzle.initialPly. Rebuild the exact position by replaying that many
  // half-moves. Do not try to apply puzzle.lastMove to puzzle.fen: that is
  // not a reliable representation of the official response and can produce
  // illegal moves such as a8e8.
  if (typeof gameData.pgn === 'string' && Number.isInteger(p?.initialPly)) {
    const completeGame = new Chess();
    completeGame.loadPgn(gameData.pgn);
    const history = completeGame.history({ verbose: true });
    if (p.initialPly < 0 || p.initialPly > history.length) {
      throw new Error(`Invalid Lichess initialPly (${p.initialPly}) for ${history.length} PGN moves.`);
    }

    const position = new Chess();
    for (const move of history.slice(0, p.initialPly)) {
      const replayed = position.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion
      });
      if (!replayed) {
        throw new Error('Could not reconstruct the Lichess puzzle position from its PGN.');
      }
    }
    return position.fen();
  }

  // Compatibility fallback for response formats that explicitly provide a
  // puzzle FEN and a legal setup move.
  if (typeof p?.fen === 'string' && p.fen.trim()) {
    const position = new Chess(p.fen);
    if (typeof p.lastMove === 'string' && p.lastMove.length >= 4) {
      const uciMove = p.lastMove;
      const played = position.move({
        from: uciMove.slice(0, 2),
        to: uciMove.slice(2, 4),
        promotion: uciMove[4] || 'q'
      });
      if (!played) throw new Error(`Lichess setup move ${uciMove} is illegal in the supplied FEN.`);
    }
    return position.fen();
  }

  throw new Error('Lichess response did not include game.pgn and puzzle.initialPly.');
}

function normaliseLichessPuzzle(data) {
  const p = data?.puzzle || data;
  if (!Array.isArray(p?.solution) || p.solution.length === 0) {
    throw new Error('Lichess returned a puzzle without a solution.');
  }
  const id = p.id || p.puzzleId;
  if (!id) throw new Error('Lichess response did not include a puzzle ID.');
  return {
    id,
    title: `Lichess puzzle · ${id}`,
    rating: p.rating,
    themes: Array.isArray(p.themes) ? p.themes : [],
    fen: getPuzzleFen(data),
    solution: p.solution,
    source: `https://lichess.org/training/${id}`
  };
}

async function fetchLichessPuzzle(url, label) {
  if (loadingPuzzle) return;
  loadingPuzzle = true;
  if ($('dailyBtn')) $('dailyBtn').disabled = true;
  if ($('nextBtn')) $('nextBtn').disabled = true;
  setStatus(`Connecting to Lichess · ${label}…`);

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    });
    if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}`);
    const data = await response.json();
    const next = normaliseLichessPuzzle(data);
    if (seenPuzzleIds.has(next.id)) {
      setStatus('Lichess returned a puzzle already seen in this session. Tap Next puzzle again.', 'bad');
      return;
    }
    seenPuzzleIds.add(next.id);
    resetPuzzle(next);
    setStatus(`${label} loaded. Find the best move.`, 'good');
  } catch (error) {
    setStatus(`Could not load puzzle: ${error.message}. Check your connection or try again.`, 'bad');
  } finally {
    loadingPuzzle = false;
    if ($('dailyBtn')) $('dailyBtn').disabled = false;
    if ($('nextBtn')) $('nextBtn').disabled = false;
  }
}

async function loadDaily() {
  await fetchLichessPuzzle('https://lichess.org/api/puzzle/daily', 'Lichess daily puzzle');
}

async function loadNextPuzzle() {
  const theme = $('themeSelect')?.value || 'any';
  const url = new URL('https://lichess.org/api/puzzle/next');
  if (theme !== 'any') url.searchParams.set('angle', theme);
  const label = theme === 'any' ? 'Random Lichess puzzle' : `${formatTheme(theme)} puzzle`;
  await fetchLichessPuzzle(url.toString(), label);
}

function prepareMateInOne(data) {
  // getPuzzleFen() has already applied Lichess's opponent setup move.
  // A Mate in 1 puzzle must have one player move that immediately checkmates.
  if (!Array.isArray(data.solution) || data.solution.length !== 1) return false;
  try {
    const test = new Chess(data.fen);
    const uciMove = data.solution[0];
    const result = test.move({
      from: uciMove.slice(0, 2),
      to: uciMove.slice(2, 4),
      promotion: uciMove[4] || 'q'
    });
    return Boolean(result && test.isCheckmate());
  } catch {
    return false;
  }
}

async function loadMateInOne() {
  if (loadingPuzzle) return;
  if (mateSolvedIds.length >= MATE_TARGET) {
    mateChallengeActive = false;
    setStatus('You have completed all 100 Mate in 1 puzzles!', 'good');
    updateMateProgress();
    return;
  }

  loadingPuzzle = true;
  mateChallengeActive = true;
  if ($('mateChallengeBtn')) $('mateChallengeBtn').disabled = true;
  if ($('nextBtn')) $('nextBtn').disabled = true;
  setStatus('Finding a new, verified Mate in 1 puzzle on Lichess…');

  try {
    let accepted = null;
    const maxAttempts = 25;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const response = await fetch('https://lichess.org/api/puzzle/next?angle=mateIn1', {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}`);
      const raw = await response.json();
      const candidate = normaliseLichessPuzzle(raw);

      if (mateSolvedIds.includes(candidate.id) || seenPuzzleIds.has(candidate.id)) continue;
      if (!candidate.themes.includes('mateIn1')) continue;
      if (!prepareMateInOne(candidate)) continue;
      accepted = candidate;
      break;
    }

    if (!accepted) {
      throw new Error('Lichess did not return a new, verifiable one-move checkmate after 25 attempts. Please retry.');
    }

    seenPuzzleIds.add(accepted.id);
    puzzle = accepted;
    game = new Chess(accepted.fen);
    solutionIndex = 0;
    selected = null;
    solved = false;
    revealed = false;
    moveHistory = [];
    mateMode = true;

    if ($('puzzleTitle')) $('puzzleTitle').textContent = `Mate in 1 · ${accepted.id}`;
    if ($('ratingPill')) $('ratingPill').textContent = `${accepted.rating || '—'} RATING`;
    if ($('themeText')) $('themeText').textContent = 'Mate in 1 · Checkmate';
    if ($('difficultyText')) $('difficultyText').textContent = !accepted.rating ? 'Unrated' : accepted.rating < 1200 ? 'Beginner' : accepted.rating < 1800 ? 'Intermediate' : 'Advanced';
    if ($('sourceLink')) $('sourceLink').href = accepted.source;
    if ($('hintBtn')) $('hintBtn').disabled = false;
    if ($('solutionBtn')) $('solutionBtn').disabled = false;

    setStatus(`${game.turn() === 'w' ? 'White' : 'Black'} to move: find the checkmating move.`, 'good');
    updateMateProgress();
    render();
  } catch (error) {
    setStatus(`Mate in 1 loading failed: ${error.message}`, 'bad');
  } finally {
    loadingPuzzle = false;
    if ($('mateChallengeBtn')) $('mateChallengeBtn').disabled = false;
    if ($('nextBtn')) $('nextBtn').disabled = false;
    updateMateProgress();
  }
}

function showHint() {
  if (solved || revealed) return;
  hints++;
  const move = puzzle.solution[solutionIndex];
  if (!move) return;
  const from = move.slice(0, 2);
  const to = move.slice(2, 4);
  setStatus(`Hint: look at the piece on ${from}. Its target is ${to}.`);
}

function showSolution() {
  if (solved || revealed) return;
  revealed = true;
  attempts++;
  const visibleLine = mateMode ? puzzle.solution.slice(solutionIndex) : puzzle.solution;
  setStatus(`Solution: ${visibleLine.join(' → ')}. Load another puzzle to continue.`);
  updateScore();
  if ($('solutionBtn')) $('solutionBtn').disabled = true;
  render();
}

if ($('dailyBtn')) $('dailyBtn').addEventListener('click', loadDaily);
if ($('mateChallengeBtn')) $('mateChallengeBtn').addEventListener('click', () => {
  clearMateAutoTimer();
  mateChallengeActive = true;
  loadMateInOne();
});
if ($('sampleBtn')) $('sampleBtn').addEventListener('click', () => resetPuzzle(sample));
if ($('hintBtn')) $('hintBtn').addEventListener('click', showHint);
if ($('solutionBtn')) $('solutionBtn').addEventListener('click', showSolution);
if ($('nextBtn')) $('nextBtn').addEventListener('click', loadNextPuzzle);

resetPuzzle(sample);
updateScore();
updateMateProgress();
