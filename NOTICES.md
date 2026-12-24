# ChessBestMove

Codex, an AI by OpenAI, generated the extension code. It may contain errors.
The software comes without warranty and is distributed under the GNU GPL
version 3. See LICENSE for the full license (LICENSE.txt in the package).
Source code and build instructions are available at
https://github.com/KoalApenas/ChessBestMove

## Bundled components

* Stockfish.js 18.0.8, single-threaded Lite build, by Nathan Rugg and contributors.
  Copyright 2026 Chess.com, LLC. Based on Stockfish by T. Romstad, M. Costalba,
  J. Kiiski, G. Linscott and other contributors. GNU GPL v3.
  The package includes unmodified copies of stockfish-18-lite-single.js and
  stockfish-18-lite-single.wasm. The corresponding source code, scripts and
  build instructions are available at
  https://github.com/nmrugg/stockfish.js/tree/93c994592dcf3b4b21052ab925e9b534df9c0918
* chess.js 1.4.0 by Jeff Hlywa and contributors. The BSD-2-Clause license
  is in chess.js-LICENSE.txt in the package and at
  https://github.com/jhlywa/chess.js/blob/v1.4.0/LICENSE
* chessops 0.15.2 by Niklas Fiekas. GNU GPL v3 or later (GPL-3.0-or-later).
  See chessops-LICENSE.txt in the package. Source code and license at
  https://github.com/niklasf/chessops/tree/6e569db89d19c1a6d4cbd151d2c9c6e88f5174f4
* @badrap/result 0.3.1 by Joachim Viide, a dependency of chessops.
  Copyright (c) 2018 Badrap Oy. MIT License.
  See badrap-result-LICENSE.txt in the package. Source code and license at
  https://github.com/badrap/result/tree/e654b25ced8b3acb9f4fec537d4f3d589d844b9a
* Opening names, ECO codes and lines from lichess-org/chess-openings,
  released under CC0 1.0. The extension includes an index generated from
  tables a.tsv through e.tsv by scripts/generate-opening-book.js.
  https://github.com/lichess-org/chess-openings/tree/48a8c0e733facfdc9a3723fe882e51ec28014074#copyright
  https://creativecommons.org/publicdomain/zero/1.0/

## Piece sets

The 60 optional SVGs in src/pieces (pieces in the package) are unmodified
copies of the sets published by Lichess. Each set has its own license
permitting commercial use.

* Source files
  https://github.com/lichess-org/lila/tree/ab2dba6d0846475e49b0a401fee1cc9136a070ed/public/piece
* Licenses by set
  https://github.com/lichess-org/lila/blob/ab2dba6d0846475e49b0a401fee1cc9136a070ed/COPYING.md

### Chessnut

Copyright 2015 Alexis Luengas. Apache License 2.0.
See pieces/chessnut/LICENSE.txt for the full license.
https://github.com/LexLuengas/chessnut-pieces/tree/2b8eaf14a31edad7e9deb53b1473e1d4857868a9

### Fantasy, Celtic and Spatial

Copyright (c) Maurizio Monge. MIT License.
All three sets share the license in pieces/fantasy/LICENSE.txt.
https://github.com/maurimo/chess-art/tree/18baed27e8a2a721f1d60e7e27452166b3e20c1b

### RhosGFX

Vector Chess Pieces by RhosGFX. CC0 1.0 Universal.
https://rhosgfx.itch.io/vector-chess-pieces
https://creativecommons.org/publicdomain/zero/1.0/

## External services

Stockfish.online permits noncommercial use under its own terms.
https://www.stockfish.online/LICENSE

ChessBestMove is an independent project with no affiliation with Chess.com,
Stockfish or Jacute Technologies.
