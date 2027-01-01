# Nick's Gambit — WebChess

**Live demo:** <https://nickshulhin.com/chess.html>

Nick's Gambit is a polished peer-to-peer chess game that runs entirely in the browser — no accounts and no backend. Start a game and share a six-character code or link; a friend joins directly over an encrypted WebRTC data channel.

## Features

- **Local, bot and P2P play** — pass-and-play on one device, a built-in alpha-beta bot for solo practice, or invite a friend with a code/link.
- **Full chess rules** — legal move generation, castling, en passant, promotion, check/checkmate/stalemate, threefold repetition, insufficient material and the fifty-move rule.
- **Clocks and time controls** — preset bullet, blitz, rapid and classical controls with increments, plus custom controls and unlimited games.
- **Game tools** — click or drag moves, board flip, move replay, PGN copy/download, draw offers, resignations and rematches.
- **Chaos Cards and reactions** — optional Chaos Cards mode and 64 animated meme/sticker reactions sent during a game.
- **No build step** — plain HTML, CSS and JavaScript. The whole project is static.

## Run locally

Serve the project folder with any static file server. For example:

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

Or:

```bash
npm start
```

WebRTC and clipboard features work best on `http://localhost` or HTTPS. Opening `index.html` directly from `file://` may restrict some browser APIs.

## Project structure

```
index.html              page markup
chess/
  app.js                UI, clocks, replay, local/bot games and P2P networking
  engine.js             dependency-free chess rules and alpha-beta bot
  chess.css             interface styles
  vendor/
    peerjs.min.js       WebRTC data-channel helper
    peerjs.LICENSE.txt
assets/
  pieces/               Cburnett SVG chess pieces + licence
  stickers/             64 reaction images (WebP)
  gambit-icon.svg       project icon
  favicon.ico
```

## How P2P works

There is no game server. Players connect through PeerJS's public broker and public STUN servers to establish a direct WebRTC data channel; moves, clocks and reactions travel peer-to-peer. As with any WebRTC app, a direct connection can fail on restrictive networks where STUN alone is insufficient.

## Licence and credits

- **Code:** MIT — see [LICENSE](./LICENSE).
- **Chess piece artwork:** “Cburnett” by Colin M.L. Burnett, CC BY-SA 3.0, from the [lichess lila](https://github.com/lichess-org/lila/tree/master/public/piece/cburnett) project. The SVG files are redistributed unmodified; see [assets/pieces/LICENSE.txt](./assets/pieces/LICENSE.txt).
- **PeerJS:** MIT — see [chess/vendor/peerjs.LICENSE.txt](./chess/vendor/peerjs.LICENSE.txt).
- **Stickers, icon and interface** are original project assets, except where noted above.
