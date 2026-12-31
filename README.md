# ChessMind AI

An early, browser-only open-source chess puzzle trainer. No Python installation or backend is required for this prototype.

## Run locally

Because the app uses JavaScript ES modules, open it through a local static web server rather than double-clicking `index.html`:

1. Download or clone this repository.
2. Open the folder in Visual Studio Code.
3. Install the **Live Server** extension, or use any static web server.
4. Start the server and open the displayed local URL.

You can also publish the files to GitHub Pages.

## Features in v0.1

- Interactive chessboard with legal moves (powered by chess.js).
- Sample puzzle for testing.
- Load the Lichess daily puzzle through the public Lichess API.
- Puzzle hints and solution reveal.
- Basic session score.
- Responsive desktop and mobile layout.

## Planned features

- A larger puzzle library and theme/rating filters.
- Stockfish WebAssembly analysis.
- Candidate-puzzle generation from legally replayed games.
- Puzzle validation and difficulty estimation.
- Adaptive training and local progress profiles.

## Data and attribution

Lichess provides a public API and a public-domain puzzle database. This project is independent and is not affiliated with or endorsed by Lichess. Puzzle data loaded from Lichess remains attributable to its source. Follow Lichess API usage guidance and rate limits; do not scrape the website.

- Lichess API: https://lichess.org/api
- Lichess puzzle database: https://database.lichess.org/#puzzles
- chess.js: https://github.com/jhlywa/chess.js

## License

The ChessMind AI source code is released under the MIT License. This license applies to this repository's original code, not third-party libraries or external puzzle data.
