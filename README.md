# ChessMind AI

**Current release: v0.2.2**

An open-source, browser-based chess puzzle trainer. No Python installation or server is required to run the static website.

## Live website

https://mystjos.github.io/chessmind-ai/

## Features in v0.2.2

- Persistent version badge in the site header and footer.
- Release history section showing v0.1, v0.2, v0.2.1 and v0.2.2.
- Direct link to the GitHub commit history.

## Features retained from v0.2.1

- Interactive chessboard and move validation using chess.js.
- Load the Lichess daily puzzle.
- Request a new Lichess puzzle filtered by one of eight popular themes: fork, pin, checkmate, sacrifice, discovered attack, deflection, endgame, or hanging piece.
- See the app version (v0.2.1) in the header and footer.
- Show hints and solutions.
- Basic in-session solve statistics.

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
