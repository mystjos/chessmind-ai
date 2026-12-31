# ChessMind AI

**Current release: v0.3.0**

An open-source, browser-based chess puzzle trainer. No Python installation or server is required to run the static website.

## Live website

https://mystjos.github.io/chessmind-ai/

## Features in v0.3.0

- Dedicated 100-puzzle Mate in 1 challenge using the Lichess puzzle API.
- Requests puzzles tagged `mateIn1` and checks that the supplied solution really ends in checkmate.
- Automatically plays the setup move from the Lichess puzzle line so the player sees the position they must solve.
- Tracks 100 distinct solved puzzle IDs in browser local storage, across reloads on the same browser/device.
- Displays challenge progress and the current version in the header, release history and footer.

## Features retained from earlier releases

- Interactive chessboard and legal move validation using chess.js.
- Load the Lichess daily puzzle.
- Request puzzles by tactical theme: fork, pin, checkmate, sacrifice, discovered attack, deflection, endgame, or hanging piece.
- Show hints and solutions.
- Basic session solve statistics.

**Puzzle availability:** The 100-puzzle challenge fetches puzzles online as you play; it is not a bundled offline collection of 100 positions. The public Lichess endpoint is random, so duplicate results are skipped and a retry may occasionally be needed. Progress is stored locally in the browser and is not synced between devices.

## Run locally

Open `index.html` in a modern browser with an internet connection. The app imports chess.js from jsDelivr and retrieves puzzles from the Lichess API.

## Publish with GitHub Pages

Repository Settings → Pages → Deploy from a branch → `main` → `/ (root)` → Save.

## Lichess data and attribution

ChessMind AI uses the public Lichess puzzle API. Puzzle data is provided by Lichess. The complete Lichess puzzle database is also available as a downloadable CSV export from https://database.lichess.org/#puzzles and is released into the public domain (CC0). This static browser version requests puzzles from the API; it does **not** download or locally index the entire multi-million-row CSV database.

- Lichess API: https://lichess.org/api
- Lichess puzzle database: https://database.lichess.org/#puzzles
- Lichess puzzle themes: https://lichess.org/training/themes

Please use Lichess services responsibly and respect their API usage guidance. Network access is required for live puzzles.

## Licence

The ChessMind AI source code is provided under the MIT License. Third-party dependencies and puzzle data retain their own licences and terms.
