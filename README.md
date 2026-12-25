# ChessBestMove

Review finished Chess.com games for free in Chrome or Brave, including **Odds Chess** and **Chess960**. Step through the game, try a different move and see how Stockfish evaluates the new position. For practice, pick a side and a playing style.

**Built by Codex, an AI by OpenAI. The extension may contain errors.** Check the suggestions before relying on them. ChessBestMove is an independent project with no affiliation with Chess.com.

[Download ChessBestMove 2.2.0](https://github.com/KoalApenas/ChessBestMove/releases/download/v2.2.0/ChessBestMove-v2.2.0.zip) · [Release history](https://github.com/KoalApenas/ChessBestMove/releases)

![Exploring a variation with the evaluation bar on the left and an arrow showing Stockfish’s suggested reply](docs/simulacao.png)

## Installation

1. Download **ChessBestMove-v2.2.0.zip** from the [latest release](https://github.com/KoalApenas/ChessBestMove/releases/latest). Extract it to a folder you plan to keep.
2. Open `chrome://extensions` or `brave://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Pin the knight icon to your browser toolbar and open the extension. Select **EN** for English or **PT** for Portuguese. Your choice applies to the popup, practice board and game review.
5. For practice, leave **My color** on **Auto** or select **White** or **Black**. Choose a personality and turn on hints. Hints are off by default.

The extension uses Manifest V3 and requires Chromium 116 or newer. GitHub’s **Source code** archives contain the development files. To install from source, follow the [build instructions](#build-and-test).

### Updating

Finish any games and reviews in progress. Extract the new ZIP into the same folder, replacing the old files, then click **Reload** on the extension card. If you already load `dist/` from a checkout, update the checkout, rebuild and reload the extension. Reload the finished game’s tab and open a fresh review. Your preferences survive an update, but reloading the extension clears temporary reviews and diagnostics.

## Settings

Click the gear in the popup, practice board, review or diagnostics page. Settings apply across the extension in this browser profile. Your Chess.com appearance settings stay the same.

- **Theme** offers dark mode by default, light mode, a custom background and six board palettes. **Reset** restores the selected mode’s background.
- **Pieces** lets you keep the original set or switch to Chessnut, Fantasy, Celtic, Spatial or RhosGFX. These five sets come from [Lichess](https://github.com/lichess-org/lila/tree/ab2dba6d0846475e49b0a401fee1cc9136a070ed/public/piece). Their [licenses](NOTICES.md) allow commercial use. All SVGs ship in the ZIP.
- **Audio** controls the sounds for moves, captures and check. Adjust the volume and select **Preview capture** to try it.
- **Animations** lets you turn off move and capture effects or choose a speed from 0.5× to 2×. This also sets the replay speed. The board respects your system’s reduced motion preference.
- **Credits** links to the GitHub project, piece artists, engines, opening database and licenses.

<img src="docs/preferencias.png" alt="Light theme settings with a background picker, six board palettes and six piece sets" width="416">

## Practice

- **[Play bots](https://www.chess.com/play/computer)** opens the Chess.com computer board. Choose standard chess. The extension reads the position and draws arrows on your turn. You make the moves.
- **Local practice** opens a board for two friends on the same device. Agree on which side gets hints. Drag a piece, click the starting and destination squares, or use the arrow keys and **Enter**. You can flip the board, undo moves and choose a promotion piece.

The green arrow shows the first choice at 100% opacity. The blue arrow shows the second choice at 25%. If only one move is legal, you’ll see one arrow. Knight arrows follow an L, turning at a right angle after two squares.

![Local practice with hints for White](docs/treino.png)

### If arrows are missing

Open the popup on the game tab. The message below **My color** tells you how many arrows are visible or why the extension is waiting.

- **Auto** uses your player identity and the colors of the clocks. If those are unavailable, it assumes you’re at the bottom of the board. Select your side manually if detection fails. Local practice remembers the last manual selection and defaults to White.
- **Waiting for…** means it’s the other side’s turn. If it’s your turn and the popup shows the wrong color, choose **Auto** or correct the selection.
- **Position unavailable** means you should open the **Moves** tab and wait for the animation to finish. If the board or engine is unavailable, or the popup shows no message, reload the game tab. Check that the extension has access to Chess.com.
- If you see **Open a game** during a game, update the extension and reload the tab. The extension recognizes both the long and short forms of Chess.com game links.

If the game ends as **Game aborted** before the first move, the popup reports how many arrows it detected in the starting position. The tab must be in the foreground with the arrows in view. This count lives in the tab’s memory until you reload or switch games. **No arrows recorded** means the extension couldn’t confirm that any were visible. Diagnostics can’t recover data from earlier versions.

### Against people · No rating filter

**You risk an account ban.** [Chess.com’s Fair Play Policy](https://www.chess.com/legal/fair-play) prohibits engine assistance against people, even in unrated games with a friend’s consent. Use hints in local practice or [against bots](https://support.chess.com/en/articles/8614091-how-can-i-play-against-the-chess-com-bots). You can keep hints off and review a game after it ends.

**Against people** is off by default. Reserve it for private experiments with friends where all participants and Chess.com have given permission. Your opponent’s consent alone doesn’t protect your account.

- Turning on **Against people** opens a confirmation. Choosing **Cancel**, pressing **Esc** or closing the popup leaves it off.
- **Confirm** also turns on the main switch. Hints apply to **all live and daily game tabs**, including rated games and games with unknown rating status. The setting persists until you turn it off. It works even when the game’s Info tab is closed.
- Turning off **Against people** stops only hints against people. Turning off the main switch stops all hints and clears your confirmation. You’ll need to confirm again to re-enable hints against people.

<img src="docs/confirmacao.png" alt="Confirmation dialog for hints against people, with an account ban warning and Cancel and Confirm buttons" width="372">

## Free review

When a game ends, **Free review** appears in the lower-right corner, even with hints off. It works for finished rated and unrated games, bot games and local practice. Stockfish 18 Lite analyzes moves on your device without using a paid review or sending the game to an API.

The extension needs the move history. Open **Moves** if the list is hidden. The review button stays hidden for games recognized as aborted without a move.

- Your side starts at the bottom. Player names appear beside the board and in **Summary** and **Moves**. The extension uses your player identity and clock colors when available. If it can’t identify your account, it assumes you were the player initially at the bottom. Local practice uses the side selected when you open the review. Press **F** to flip the board.
- Click **Play** or press **K** to start or pause playback. At the end, press it again to restart. Use **Next move** or the right arrow key to step forward and watch captures animate. Jump to a move using the chart, move list or arrow keys.
- The badge on the destination square grades the move. The review opens in **Played**, showing the position after the actual move. **Best** shows the result of the engine’s choice. **Compare** shows both choices from the position before the move. Click a category’s count to cycle through its occurrences.
- The white area of the chart grows as White gains an advantage and the black area grows as Black improves. Dots match the badge colors. Book, Best, Excellent, Good and Inaccuracy have no dots.
- The stopwatch shows **time spent on each move** when available. If it’s missing, check [timestamp settings on Chess.com](https://support.chess.com/en/articles/8646920-how-do-i-turn-on-or-off-timestamps). A separate clock shows the time remaining only when recorded for that move. ChessBestMove never estimates earlier times from the final clock.

![Review of a knight sacrifice with an arrow showing the reply and a summary of move categories](docs/revisao.png)

### Custom starting positions

Click **Free review** as usual. ChessBestMove detects the starting position automatically from the finished game. If it needs more information, it may briefly open **Share → PGN** to read the starting position (FEN) from the game’s headers. The separate FEN box shows the currently selected position. If detection fails, let the full move list load, close any dialogs and retry.

Post-game review and exploration support **Odds Chess**, **Chess960** and other 8×8 setups that use ordinary chess rules or Chess960 castling. Each side needs one king and can have up to 16 pieces, including at most eight pawns. A review needs a valid starting position and 1–4,096 legal half-moves. Variants with different moves or winning conditions are unsupported. Live hints and local practice remain designed for standard chess.

### Explore a variation

1. Choose a starting position. **Compare** starts before the selected move, **Played** after the actual move and **Best** after the engine’s preferred move.
2. Drag a piece or click its starting and destination squares. To see the suggested reply first, select **Explore**. With the board focused, you can use the arrow keys and **Enter** to play.
3. The evaluation bar on the left follows the board orientation. The larger area shows which side is ahead. Scores are in pawns, and **M** means forced mate. A badge grades the move you just played. A translucent arrow shows the opponent’s reply. Select **Best reply** to try it.
4. Use the navigation controls to undo and redo moves. Playing a different move after going back replaces the rest of the variation. **Back to game** restores the original position. Your game history, chart and accuracy stay intact.

**To castle in Chess960**, drag the king onto the rook or click the king and then the rook. The arrow points to that rook, even if the king stays on its square. The move list shows **O-O** or **O-O-O**.

**Right-drag** to draw an orange arrow or right-click to circle a square. Hold **Shift** for red, **Ctrl** for blue or **Alt** for green. Repeat the gesture to remove a mark. Left-click or press **Esc** to clear all marks. If nothing is selected or marked, **Esc** exits exploration.

Stockfish analyzes variations locally, even with hints turned off. The suggested reply and move category can change as the search deepens. Variations stay in the tab’s memory until you leave exploration.

### How moves are graded

The summary, move list and board share the same badge colors and symbols. **Best** and **Excellent** share a green background. A star means **Best** and a thumbs-up means **Excellent**.

Before grading, the extension checks that the displayed position belongs to the game’s move sequence. When you switch games in the same tab, the current history takes priority even if the previous game was longer. Local Stockfish compares two lines at up to depth 14 and 90,000 nodes per search. If its final choice differs from the last complete comparison, the extension repeats the search once. An unresolved disagreement rules out Brilliant. Analysis time depends on your device.

**Book** identifies known opening moves and displays the ECO code and opening name only for games that start from the standard position. The local index contains 7,982 positions from 3,865 lines in the [Lichess openings database](https://github.com/lichess-org/chess-openings/tree/48a8c0e733facfdc9a3723fe882e51ec28014074). It recognizes transpositions and checks the side to move, castling rights and *en passant* availability. Known opening traps can still receive an error or mate label.

**Brilliant requires a sacrifice on Stockfish’s first choice.** The Played and Best moves must match exactly, including promotions. This is a stricter rule than [Chess.com’s published definition](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc), which also allows near-best moves. A second choice with the same score can earn Best, but never Brilliant. Explore waits for the final analysis before showing **!!**.

- **Real offer.** The opponent must have a legal capture of a piece other than a pawn. The detector counts material already taken and up to ten further captures on the square. It looks for a net offer of at least 1.2 pawns, including a rook for a minor piece. Pins, defenders and newly opened lines matter. The opponent can decline the offer.
- **New tactical idea.** Leaving an already hanging piece untouched earns no credit on its own. Moving an attacked piece to a new square can still qualify if taking it allows an immediate mate, a material-winning reply or stalemate.
- **Competitive position.** The move must preserve reasonable chances and the second choice must not already win easily. In an endgame, the next choice must fall below the Good band, following [Chess.com’s discussion of endgame sacrifices](https://www.chess.com/article/view/how-to-play-a-brilliant-move). The material and rating cutoffs are local estimates.

In the example above, **10.Ne4** is the engine’s first choice. Accepting the offer with **10...Nxe4** lets White take the queen with **11.Bxd8**. Two moves earlier, **8.Ne4** would have set the same trap, but Stockfish preferred **8.Qd2**. Only the later offer earns **!!**.

Basic grades use [Chess.com’s thresholds for expected points lost](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc). Expected points range from 0 to 1, with 0.5 for an equal position. Losing a pawn in a close game can cost more expected points than losing the same pawn with a large lead.

| Estimated points lost | Basic grade |
| --- | --- |
| 0 | Best |
| Over 0 through 0.02 | Excellent |
| Over 0.02 through 0.05 | Good |
| Over 0.05 through 0.10 | Inaccuracy |
| Over 0.10 through 0.20 | Mistake |
| Over 0.20 | Blunder |

**Great** highlights a critical first choice, including a unique way to save a draw or convert an advantage. **Tricky** highlights a new tactical threat in a good or inaccurate move. **Miss** marks an opportunity to win or deliver mate that slipped away. A **Blunder** also needs evidence of mate or a material loss, following [Chess.com’s game review update](https://www.chess.com/news/view/chesscom-launches-game-review-v2). The extension checks for immediate compensation, including captures on other squares. A large drop without those consequences gets Mistake or Miss.

Move grades and accuracy are **independent estimates**. ChessBestMove uses the [Lichess evaluation curve](https://lichess.org/page/accuracy) as a starting point and adjusts it for the player’s visible rating. With no rating available, it uses the neutral curve. Each side’s accuracy is the average of `100 / (1 + 5 × expected points lost)` across its analyzed moves. Results can differ from Chess.com’s. Chess.com also explains why [its own instant summary and full review can disagree](https://support.chess.com/en/articles/8584089-how-does-game-review-work).

## Personalities

<img src="docs/painel.png" alt="Extension popup with automatic color detection and the Tricky personality selected" width="372">

| Style | How it selects moves |
| --- | --- |
| Default | Compares the local result with Stockfish.online. Protects a forced mate or an equally deep local search from a conflicting API result. A legal mate in one takes priority. |
| Sacrificer | Favors a qualifying first-choice sacrifice, then a line that prepares a legal sacrifice next turn (up to 0.05 expected points lost), then a competitive material offer (up to 0.10). The last two choices are style preferences. |
| Noob | Waits for a complete comparison of every legal move at the same depth, including underpromotions. Shows the two lowest scores from the moving side’s perspective. |
| Tricky | Looks for a Good move or Inaccuracy with a sacrifice, fork or mate threat absent from the first choice. Filters out simple retreats, recaptures, apparent attacks by pinned pieces and loose pawns without a threat. |

Sacrificer and Tricky draw on [Chess.com’s public criteria](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc). Chess.com considers player ratings and, for Tricky moves, how rarely players of similar strength choose the move. Hints use the neutral expected-points curve and local tactical patterns. The review uses the visible player rating when available. **An official badge is never guaranteed.**

Arrows can change as the engine searches deeper. Sacrificer and Tricky preserve detected forced mates and fall back to the engine evaluation when no move matches the style.

## How hints work

- The extension looks for a complete FEN position, including piece placement, side to move, castling rights and *en passant* availability. It checks the pieces against the board on the page. If the site omits the full position, the extension tries to verify it from the move history or a legal move from the previous position. Hints pause when there’s too little information.
- Default queries [Stockfish.online](https://www.stockfish.online/docs.php) at depth 13 while Stockfish 18 Lite runs locally. The API returns one line. Its `ponder` field gives an opponent’s reply. Local MultiPV analysis supplies the second suggestion.
- Local hints remain available if the API fails or takes longer than three seconds. The other three personalities use only the local engine and compare all legal moves. Local search takes up to 850 ms for Default and 1,200 ms for other styles, plus startup time.
- Changing the position, color or personality cancels the previous search. The main switch controls hints across all tabs. Flipping the board only changes its orientation.

## Privacy and permissions

Open **ChessBestMove → Diagnostics** to check how the extension read moves, opened a review and ran local analysis. If reading fails, the log shows the reason and, when possible, the half-move number. It keeps the last 32 events in `storage.session` with timestamps, codes and counts. It excludes names, links, game IDs, positions and moves. Anyone with access to the browser profile can view the log. The extension never sends it to the site or the developer. **Clear log** clears only the diagnostics.

The extension stores language, color, personality and switch settings in `storage.local`. It reads the board, player information and move history in the current tab. When you request a review, it saves the starting position, moves, your side, player names, ratings and available times in `storage.session`. It keeps up to 20 reviews per browser session. Ratings are used only to grade moves locally.

The **Share → PGN** fallback runs only when you request a review of a finished game. It reads the preview locally. The extension never copies, downloads, saves or sends the full PGN.

An `offscreen` document runs the hint engine in a Web Worker. The extension bundles the code and WebAssembly and keeps up to 64 hint results in memory. It requires no account of its own and has no ads or telemetry.

With Default hints enabled, the extension sends each new position’s FEN and search depth to `https://stockfish.online/api/s/v2.php` on the selected side’s turn. The request omits cookies, your username and the game URL. The server receives your IP address as part of the connection. For fully local analysis, choose another personality before turning on hints.

## Build and test

Use Node.js 24 and npm from the project root.

```sh
npm ci
npm test
npm run build
```

Load `dist/` as an unpacked extension. The build also writes the release ZIP to the project root.

The unit tests check all 960 starting layouts, castling rights, illegal setups and castling with a stationary king or rook. Engine tests use the bundled Stockfish to verify Chess960 moves in reviews and variations.

The source includes the opening index. To rebuild it, run `node scripts/generate-opening-book.js` with an internet connection. The script downloads five tables from a pinned revision of the CC0 database and generates `src/opening-data.json`.

### Integration tests

```sh
npx playwright install chromium --no-shell
npm run test:browser
node scripts/browser-test.js --online
```

The default browser run blocks the API to exercise the local engine. The last command also tests the real API with the starting position. To run with Brave, set `BROWSER_PATH` to its executable path. Tests use temporary profiles, the bundled WebAssembly engine and local test pages that reproduce the board elements. They never open a game against a person.

- Review tests cover Portuguese and English, opening badges, player names, times, ratings and categories. They check capture animations on consecutive moves, including the last move of a game. A game-switching test loads 42-, 31- and 21-ply games in one tab and checks both versions of the knight offer above.
- Custom setup tests replay an anonymized 57-ply Odds Chess game through checkmate using the PGN preview. They also check direct Chess960 detection, castling by click and drag, and undo and redo after castling.
- Exploration tests cover clicks, dragging, keyboard controls, search cancellation, checkmate, underpromotion, *en passant*, annotations, original game preservation and the evaluation bar in both orientations. Other tests check all 60 additional SVGs, palettes, saved preferences, synthesized sounds, animation speed and local diagnostics.
- Browser tests simulate Chess.com’s URL change, direct navigation to the short URL and switching from White to **Auto**. They check both hints for Black and both opening hints for White, including legality, opacity, visible arrow pixels and removal after an abort with no moves. They also check the post-game arrow count, switching games and a page that makes the arrows transparent.

Changes to Chess.com can affect board detection. These tests don’t establish that hints work in a real game against a person. Local practice runs independently of the site.

To recreate the English screenshots in this guide, run `node scripts/docs-screenshots.js` after building the extension. The script saves the images in `artifacts/readme-en/` using a temporary profile and sample games.

## License

The code is free software under the [GNU GPL v3](LICENSE). You may use, study, modify and redistribute it under that license. See [component credits and sources](NOTICES.md). The [Stockfish.online service](https://www.stockfish.online/LICENSE) permits noncommercial use. For commercial use, remove the integration or obtain permission from the service provider.
