# Chess coach

Live at https://chess.jslim.dev

Play against Stockfish in the browser. Every move you make is rated
(best / good / inaccuracy / mistake / blunder). On a mistake or blunder the
game pauses and the board plays out an animated simulation:

1. **What happens**: your move, then the engine's punishing reply line, with
   arrows, threatened pieces pulsing and a running caption (forks, hanging
   pieces, removed defenders, mates).
2. **Better move**: rewinds and plays the engine's best move and its line instead.

Then take the move back and retry, or keep playing.

**Hint** works in three steps: a short idea first ("Claim the center with a pawn"),
then which piece to move, then the move itself.

English and Korean (한국어) are available from the switch in the top corner.

## Run it

    ./serve.sh        # then open http://localhost:8000

(Any static server works; it must serve `.wasm` as `application/wasm`.)

## Files

- `index.html`, `style.css`, `app.js`: the app (no build step)
- `i18n.js`: all text, English and Korean
- `pieces/`: "cburnett" piece set (GPLv2+, see license file)
- `vendor/chess.js`: chess.js 1.4.0 (move rules)
- `engine/`: Stockfish 18 lite, single-threaded WASM (GPL-3.0, see license file)

## Deploy

Hosted on Cloudflare Pages, connected to this repo: no build command, output directory `/`.
Every push to `main` deploys. Custom domain: `chess.jslim.dev`.

## License

GPL-3.0 (see `LICENSE`). Stockfish is GPL-3.0 and the cburnett pieces are GPLv2+.
