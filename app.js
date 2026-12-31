import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm';

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const pieces = { K:'♔', Q:'♕', R:'♖', B:'♗', N:'♘', P:'♙', k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' };
const sample = {
  title: 'Checkmate in one', rating: 600, themes: ['mateIn1', 'checkmate'],
  fen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 1',
  solution: ['g6g7'],
  source: 'https://lichess.org/training/fork'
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
const seenPuzzleIds = new Set();

function squareName(file, rank) { return 'abcdefgh'[file] + (8-rank); }
function render() {
  boardEl.innerHTML = '';
  const legal = selected ? game.moves({ square: selected, verbose: true }) : [];
  const targets = new Map(legal.map(m => [m.to, m]));
  const rows = game.board();
  rows.forEach((row, r) => row.forEach((piece, f) => {
    const sq = squareName(f, r);
    const button = document.createElement('button');
    button.type = 'button'; button.className = `square ${(r+f)%2===0?'light':'dark'}`;
    button.setAttribute('role','gridcell'); button.setAttribute('aria-label', `${sq}${piece ? ' '+(piece.color==='w'?'white ':'black ')+piece.type : ''}`);
    if (selected === sq) button.classList.add('selected');
    if (targets.has(sq)) button.classList.add(targets.get(sq).captured ? 'capture' : 'target');
    if (piece) {
      const span = document.createElement('span'); span.className = `piece ${piece.color==='w'?'white':'black'}`; span.textContent = pieces[piece.color==='w'?piece.type.toUpperCase():piece.type]; button.append(span);
    }
    if (f===0) { const c=document.createElement('span');c.className='coord rank';c.textContent=8-r;button.append(c); }
    if (r===7) { const c=document.createElement('span');c.className='coord file';c.textContent='abcdefgh'[f];button.append(c); }
    button.addEventListener('click',()=>onSquare(sq)); boardEl.append(button);
  }));
  $('turnLabel').textContent = game.turn()==='w' ? 'White to move' : 'Black to move';
  $('moveCounter').textContent = `Move ${game.moveNumber()}`;
}
function uci(move) { return move.from + move.to + (move.promotion || ''); }
function setStatus(text, kind='normal') {
  $('statusText').textContent = text;
  const dot = document.querySelector('.status-dot');
  dot.style.background = kind==='good' ? '#a3e635' : kind==='bad' ? '#fb7185' : '#a3e635';
}
function updateScore() {
  $('scoreText').textContent = `${correct} solved · ${attempts} tried`;
  $('progressFill').style.width = attempts ? `${Math.round(correct/attempts*100)}%` : '0%';
}
function onSquare(sq) {
  if (solved || revealed) return;
  const piece = game.get(sq);
  if (selected) {
    const moves = game.moves({ square:selected, verbose:true });
    const target = moves.find(m=>m.to===sq);
    if (target) { makePlayerMove(target); return; }
  }
  if (piece && piece.color===game.turn()) { selected=sq; render(); return; }
  selected=null; render();
}
function makePlayerMove(move) {
  const played = game.move({from:move.from,to:move.to,promotion:'q'});
  selected=null;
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
    solved=true; attempts++; correct++; setStatus('Excellent! Puzzle solved.','good'); updateScore(); render(); return;
  }
  // Lichess solution lines alternate between the player's move and the forced reply.
  const reply = puzzle.solution[solutionIndex];
  const from=reply.slice(0,2), to=reply.slice(2,4), promotion=reply[4]||'q';
  const response = game.move({from,to,promotion});
  if (!response) { setStatus('Puzzle line could not be replayed. Try another puzzle.','bad'); render(); return; }
  solutionIndex++;
  if (solutionIndex >= puzzle.solution.length) {
    solved=true; attempts++; correct++; setStatus('Excellent! Puzzle solved.','good'); updateScore(); render(); return;
  }
  setStatus('Good move. Find the next move.','good'); render();
}
function formatTheme(theme) {
  const labels = {
    fork: 'Fork', pin: 'Pin', mate: 'Checkmate', sacrifice: 'Sacrifice',
    discoveredAttack: 'Discovered attack', deflection: 'Deflection',
    endgame: 'Endgame', hangingPiece: 'Hanging piece', mateIn1: 'Mate in 1',
    mateIn2: 'Mate in 2', crushing: 'Crushing', advantage: 'Advantage'
  };
  return labels[theme] || theme.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
}

function resetPuzzle(data) {
  puzzle=data; game=new Chess(data.fen); solutionIndex=0; selected=null; solved=false; revealed=false; moveHistory=[];
  $('puzzleTitle').textContent=data.title || 'Lichess puzzle';
  $('ratingPill').textContent=data.rating ? `${data.rating} RATING` : 'PUZZLE';
  $('themeText').textContent=(data.themes||['Tactics']).slice(0,2).map(formatTheme).join(', ');
  $('difficultyText').textContent=data.rating ? (data.rating<1200?'Beginner':data.rating<1800?'Intermediate':'Advanced') : 'Unrated';
  $('sourceLink').href=data.source || 'https://lichess.org/training';
  $('hintBtn').disabled=false; $('solutionBtn').disabled=false;
  setStatus('Find the best move.'); render();
}
function normaliseLichessPuzzle(data) {
  // Lichess puzzle endpoints wrap the puzzle metadata in a `puzzle` object.
  const p = data?.puzzle || data;
  if (!p?.fen || !Array.isArray(p.solution) || !p.solution.length) {
    throw new Error('Lichess returned incomplete puzzle data.');
  }
  const id = p.id || p.puzzleId || 'unknown';
  return {
    title: `Lichess puzzle · ${id}`,
    id,
    rating: p.rating,
    themes: Array.isArray(p.themes) ? p.themes : [],
    fen: p.fen,
    solution: p.solution,
    source: `https://lichess.org/training/${id}`
  };
}
async function fetchLichessPuzzle(url, label) {
  if (loadingPuzzle) return;
  loadingPuzzle=true;
  $('dailyBtn').disabled=true; $('nextBtn').disabled=true;
  setStatus(`Connecting to Lichess · ${label}…`);
  try {
    const response=await fetch(url, {headers:{'Accept':'application/json'}, cache:'no-store'});
    if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}`);
    const data=await response.json();
    const next=normaliseLichessPuzzle(data);
    if (next.id && seenPuzzleIds.has(next.id)) {
      setStatus('Lichess returned a puzzle already seen in this session. Tap Next puzzle again.');
      return;
    }
    if (next.id) seenPuzzleIds.add(next.id);
    resetPuzzle(next);
    setStatus(`${label} loaded. Find the best move.`, 'good');
  } catch (error) {
    setStatus(`Could not load puzzle: ${error.message}. Check your connection or try again.`, 'bad');
  } finally {
    loadingPuzzle=false; $('dailyBtn').disabled=false; $('nextBtn').disabled=false;
  }
}
async function loadDaily() {
  await fetchLichessPuzzle('https://lichess.org/api/puzzle/daily', 'Lichess daily puzzle');
}
async function loadNextPuzzle() {
  const theme = $('themeSelect').value;
  const url = new URL('https://lichess.org/api/puzzle/next');
  if (theme !== 'any') url.searchParams.set('angle', theme);
  const label = theme === 'any' ? 'Random Lichess puzzle' : `${formatTheme(theme)} puzzle`;
  await fetchLichessPuzzle(url.toString(), label);
}
function showHint() {
  if (solved || revealed) return;
  hints++;
  const move=puzzle.solution[solutionIndex];
  if (!move) return;
  const from=move.slice(0,2), to=move.slice(2,4);
  setStatus(`Hint: look at the piece on ${from}. Its target is ${to}.`);
}
function showSolution() {
  if (solved || revealed) return;
  revealed=true; attempts++;
  setStatus(`Solution: ${puzzle.solution.join(' → ')}. Load another puzzle to continue.`);
  updateScore(); $('solutionBtn').disabled=true; render();
}
$('dailyBtn').addEventListener('click',loadDaily);
$('sampleBtn').addEventListener('click',()=>resetPuzzle(sample));
$('hintBtn').addEventListener('click',showHint);
$('solutionBtn').addEventListener('click',showSolution);
$('nextBtn').addEventListener('click',loadNextPuzzle);
resetPuzzle(sample); updateScore();
