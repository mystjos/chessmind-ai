# ChessMind AI v0.6.0 — 100 Mate in 1 Challenge

A browser-only chess puzzle challenge using public Lichess puzzle data and chess.js.

## Files
- `index.html` — challenge page
- `styles.css` — responsive styling and equal-square board
- `app.js` — Lichess loading, PGN position reconstruction, legal move selection, checkmate detection, auto-advance, and local progress storage

## How to play
1. Open the GitHub Pages site.
2. Press **Start 100-puzzle challenge**.
3. Tap one of your side-to-move pieces.
4. Tap a highlighted legal destination square.
5. A move is accepted when chess.js confirms checkmate. The next puzzle loads automatically after 1.2 seconds.

Progress is stored in browser localStorage under `chessmind-mate-in-1-v060-solved`.

## Deployment
Upload `index.html`, `styles.css`, `app.js`, and `README.md` to the repository root and commit to `main`. Keep the existing LICENSE file.

## Important testing note
The app uses the Lichess `/api/puzzle/next?angle=mateIn1` endpoint. The app's puzzle position is reconstructed by replaying the source PGN through the puzzle's `lastMove`; a FEN + lastMove fallback is included. The solution array is not used to build or play the board. A player's move is accepted only if it is legal and produces checkmate. The app should be tested in a browser with network access to Lichess and the jsDelivr chess.js module.
