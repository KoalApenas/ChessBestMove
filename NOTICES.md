# ChessBestMove

Código da extensão gerado pelo Codex, IA da OpenAI. Pode conter erros. Sem garantia.
Distribuído sob a GNU GPL versão 3. A licença completa está em LICENSE
(LICENSE.txt no pacote). Código e instruções de compilação em
https://github.com/KoalApenas/ChessBestMove

## Componentes incorporados

* Stockfish.js 18.0.8, versão Lite de uma thread, de Nathan Rugg e colaboradores.
  Copyright 2026 Chess.com, LLC. Baseado em Stockfish de T. Romstad, M. Costalba,
  J. Kiiski, G. Linscott e demais colaboradores. GNU GPL v3.
  Os arquivos stockfish-18-lite-single.js e stockfish-18-lite-single.wasm
  são distribuídos sem modificações. Código-fonte correspondente, scripts
  e instruções de compilação disponíveis em
  https://github.com/nmrugg/stockfish.js/tree/93c994592dcf3b4b21052ab925e9b534df9c0918
* chess.js 1.4.0, de Jeff Hlywa e colaboradores. Licença BSD-2-Clause
  em chess.js-LICENSE.txt no pacote e em
  https://github.com/jhlywa/chess.js/blob/v1.4.0/LICENSE
* Nomes, códigos ECO e linhas de abertura de lichess-org/chess-openings,
  disponibilizados sob CC0 1.0. A extensão inclui um índice gerado a partir
  das tabelas a.tsv a e.tsv pela rotina scripts/generate-opening-book.js.
  https://github.com/lichess-org/chess-openings/tree/48a8c0e733facfdc9a3723fe882e51ec28014074#copyright
  https://creativecommons.org/publicdomain/zero/1.0/

## Conjuntos de peças

Os 60 SVGs opcionais em src/pieces (pieces no pacote) são cópias sem
alterações dos conjuntos publicados pelo Lichess. Cada conjunto tem sua
própria licença e permite uso comercial.

* Arquivos de origem em
  https://github.com/lichess-org/lila/tree/ab2dba6d0846475e49b0a401fee1cc9136a070ed/public/piece
* Licenças por conjunto em
  https://github.com/lichess-org/lila/blob/ab2dba6d0846475e49b0a401fee1cc9136a070ed/COPYING.md

### Chessnut

Copyright 2015 Alexis Luengas. Apache License 2.0.
Licença integral em pieces/chessnut/LICENSE.txt.
https://github.com/LexLuengas/chessnut-pieces/tree/2b8eaf14a31edad7e9deb53b1473e1d4857868a9

### Fantasy, Celtic e Spatial

Copyright (c) Maurizio Monge. Licença MIT.
Os três conjuntos compartilham a licença em pieces/fantasy/LICENSE.txt.
https://github.com/maurimo/chess-art/tree/18baed27e8a2a721f1d60e7e27452166b3e20c1b

### RhosGFX

Vector Chess Pieces, por RhosGFX. CC0 1.0 Universal.
https://rhosgfx.itch.io/vector-chess-pieces
https://creativecommons.org/publicdomain/zero/1.0/

## Serviços externos

O serviço Stockfish.online tem termos próprios e permite uso não comercial.
https://www.stockfish.online/LICENSE

Projeto independente, sem afiliação com Chess.com, Stockfish ou Jacute Technologies.
