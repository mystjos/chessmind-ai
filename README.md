# ChessMind AI v0.4.0 — Mate in 1 Challenge

A minimal browser-only chess puzzle trainer focused exclusively on solving 100 unique Mate in 1 puzzles from the public Lichess puzzle API.

## Files
- `index.html` — single-page app structure
- `styles.css` — responsive dark interface and chessboard
- `app.js` — Lichess integration, position reconstruction, move validation and progress tracking

## Run
No Python, Node.js or build step is required. Open `index.html` through a static web server, or publish the repository with GitHub Pages.

## Lichess puzzle handling
The Lichess puzzle FEN is the position before the opponent's setup move. The app applies `puzzle.lastMove` once to create the position shown to the solver. It validates `puzzle.solution[0]` on a separate temporary chess game, without changing the displayed game. The player's move is only applied after the player selects it on the board.

Puzzles are fetched from `https://lichess.org/api/puzzle/next?angle=mateIn1`. Solved puzzle IDs are saved in browser local storage.

## Attribution
Puzzle data is provided by Lichess. See https://database.lichess.org/ and https://lichess.org/api/.
