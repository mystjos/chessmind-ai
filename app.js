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
const MATE_TARGET = 100;
const MATE_STORAGE_KEY = 'chessmind-mate-in-1-solved-v1';
let mateMode = false;
let mateSolvedIds = loadMateSolvedIds();
function loadMateSolvedIds() { try { const v=JSON.parse(localStorage.getItem(MATE_STORAGE_KEY)||'[]'); return Array.isArray(v)?v.filter(x=>typeof x==='string'):[]; } catch { return []; } }
function saveMateSolvedIds() { try { localStorage.setItem(MATE_STORAGE_KEY, JSON.stringify(mateSolvedIds)); } catch {} }
function updateMateProgress() { const n=Math.min(mateSolvedIds.length,MATE_TARGET); $('mateProgressText').textContent=`${n} / ${MATE_TARGET} solved`; $('mateProgressFill').style.width=`${n/MATE_TARGET*100}%`; $('mateChallengeNote').textContent=n>=MATE_TARGET?'Challenge complete! You solved 100 unique Mate in 1 puzzles.':'Solve 100 different one-move checkmates. Your progress is saved on this device.'; if(n>=MATE_TARGET) $('mateChallengeNote').classList.add('challenge-complete'); }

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
    if (mateMode && !game.isCheckmate()) {
      game.undo(); solutionIndex--; setStatus('That move does not deliver checkmate. Try again.','bad'); render(); return;
    }
    solved=true; attempts++; correct++;
    if (mateMode && puzzle.id && !mateSolvedIds.includes(puzzle.id)) { mateSolvedIds.push(puzzle.id); saveMateSolvedIds(); updateMateProgress(); }
    setStatus(mateMode ? `Checkmate! Puzzle solved · ${mateSolvedIds.length}/${MATE_TARGET}` : 'Excellent! Puzzle solved.','good'); updateScore(); render(); return;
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
  mateMode=false; puzzle=data; game=new Chess(data.fen); solutionIndex=0; selected=null; solved=false; revealed=false; moveHistory=[];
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
function prepareMateInOne(data) {
  // Lichess FEN is the position before the opponent's setup move. The first
  // UCI move is played automatically; the second must be the player's mate.
  if (!Array.isArray(data.solution) || data.solution.length !== 2) return null;
  const test = new Chess(data.fen);
  const applyUci = (chess, u) => chess.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'});
  try {
    if (!applyUci(test, data.solution[0])) return null;
    const matingMove = applyUci(test, data.solution[1]);
    if (!matingMove || !test.isCheckmate()) return null;
  } catch { return null; }
  const live = new Chess(data.fen);
  if (!applyUci(live, data.solution[0])) return null;
  return live;
}
async function loadMateInOne() {
  if (loadingPuzzle) return;
  if (mateSolvedIds.length >= MATE_TARGET) { setStatus('You have completed all 100 Mate in 1 puzzles!','good'); return; }
  loadingPuzzle=true; $('mateChallengeBtn').disabled=true; $('nextBtn').disabled=true;
  setStatus('Finding a new, verified Mate in 1 puzzle on Lichess…');
  try {
    // The API returns random puzzles matching the mateIn1 theme. Retry duplicates
    // because the public endpoint does not provide a sequential database cursor.
    let accepted=null; let prepared=null;
    for (let attempt=0; attempt<15; attempt++) {
      const response=await fetch('https://lichess.org/api/puzzle/next?angle=mateIn1',{headers:{'Accept':'application/json'},cache:'no-store'});
      if (!response.ok) throw new Error(`Lichess returned HTTP ${response.status}`);
      const raw=await response.json(); const candidate=normaliseLichessPuzzle(raw);
      if (!candidate.id || mateSolvedIds.includes(candidate.id) || seenPuzzleIds.has(candidate.id)) continue;
      if (!(candidate.themes||[]).includes('mateIn1')) continue;
      const board=prepareMateInOne(candidate); if (!board) continue;
      accepted=candidate; prepared=board; break;
    }
    if (!accepted) throw new Error('Could not find a new valid puzzle after several attempts. Please try again.');
    seenPuzzleIds.add(accepted.id); puzzle=accepted; game=prepared; solutionIndex=1; selected=null; solved=false; revealed=false; moveHistory=[]; mateMode=true;
    $('puzzleTitle').textContent=`Mate in 1 · ${accepted.id}`; $('ratingPill').textContent=`${accepted.rating} RATING`;
    $('themeText').textContent='Mate in 1'; $('difficultyText').textContent=accepted.rating<1200?'Beginner':accepted.rating<1800?'Intermediate':'Advanced';
    $('sourceLink').href=accepted.source; $('hintBtn').disabled=false; $('solutionBtn').disabled=false;
    setStatus('White/Black to move: find the checkmating move.','good'); render();
  } catch(error) { setStatus(`Mate in 1 loading failed: ${error.message}`,'bad'); }
  finally { loadingPuzzle=false; $('mateChallengeBtn').disabled=false; $('nextBtn').disabled=false; updateMateProgress(); }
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
  const visibleLine = mateMode ? puzzle.solution.slice(solutionIndex) : puzzle.solution;
  setStatus(`Solution: ${visibleLine.join(' → ')}. Load another puzzle to continue.`);
  updateScore(); $('solutionBtn').disabled=true; render();
}
$('dailyBtn').addEventListener('click',loadDaily);
$('mateChallengeBtn').addEventListener('click',loadMateInOne);
$('sampleBtn').addEventListener('click',()=>resetPuzzle(sample));
$('hintBtn').addEventListener('click',showHint);
$('solutionBtn').addEventListener('click',showSolution);
$('nextBtn').addEventListener('click',loadNextPuzzle);
resetPuzzle(sample); updateScore(); updateMateProgress();
