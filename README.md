# Chess coach

**Play the engine. When you blunder, watch why.**

▶ **[chess.jslim.dev](https://chess.jslim.dev)**

Most chess apps tell you a move was a blunder and show the best move. They rarely show you *what goes wrong*.
Chess coach pauses the game after a mistake and plays it out on the board: your move, the reply that punishes it,
and what you lose. Then it rewinds and shows the better move.

![The replay after a blunder: the board shows the bishop left hanging, with a caption explaining why](docs/replay.png)

## Features

- **Play Stockfish** as White or Black, at four strengths from Beginner to Strong.
- **Every move gets a rating**: best ★, good ✓, inaccuracy ?!, mistake ?, blunder ??.
- **Animated replays** after a mistake or blunder:
  - **What happens**: your move, then the engine's punishing line, with arrows, threatened pieces pulsing red,
    and a caption for each step ("nothing defends a6, so your bishop can simply be taken", "that's a fork").
  - **Better move**: the same position, with the engine's choice and how it continues.
  - Then **take back and retry**, or keep playing. Tap any rated move in the list to watch its replay again.
- **Hints in three steps**: a short idea first ("Claim the center with a pawn", "Your knight is in danger"),
  then the piece to move, then the move itself.
- **English and Korean** (한국어), picked from your browser language and switchable at any time.
- Pawn promotion choice, a Win / Lose / Draw screen, and your game is saved if you reload.

![A hint: "Claim the center with a pawn", with the pawn to move circled](docs/hint.png)

## How it works

Everything runs in your browser. There's no server and no account.

- [Stockfish 18](https://stockfishchess.org/) (lite, single-threaded WebAssembly build from
  [stockfish.js](https://github.com/nmrugg/stockfish.js)) runs in two Web Workers: one plays against you, the other
  analyses your moves.
- Each move is rated by the drop in winning chances between the position before it and after it.
- The replay captions come from simple rules on top of the engine's lines: hanging pieces, a defender moved away,
  forks, threats and forced mates. No AI-written text, so the explanations always match the board.
- [chess.js](https://github.com/jhlywa/chess.js) handles the rules of chess.

## Run it locally

No build step. Serve the folder with any static server that sends `.wasm` as `application/wasm`:

```bash
./serve.sh          # http://localhost:8000
```

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `style.css`, `app.js` | the app |
| `i18n.js` | every piece of text, English and Korean |
| `engine/` | Stockfish 18 lite (WASM) |
| `vendor/chess.js` | chess.js 1.4.0 |
| `pieces/` | the cburnett piece set (SVG) |

## Deploy

Hosted on Cloudflare Pages, connected to this repo: no build command, output directory `/`.
Every push to `main` deploys to [chess.jslim.dev](https://chess.jslim.dev).

## License

GPL-3.0, see [LICENSE](LICENSE). Stockfish is GPL-3.0, and the
[cburnett pieces](https://github.com/lichess-org/lila/tree/master/public/piece/cburnett) by Colin M.L. Burnett are GPLv2+.
